package api

// Wallpaper pool and shared glass tuning (fork additions).
//
// The page never reaches the internet for its background: every host keeps a
// pool of images in <data>/wallpapers and GET /api/wallpaper redirects to a
// random one of them (served same-origin with a long cache, so the glass can
// read its pixels and the browser keeps what it has seen).
//
// The pool is filled on the server:
//   - HEARTH_WALLPAPER_FETCH: a random-image API (e.g. the luvbree one the
//     Homepage dashboard uses). Such APIs sit behind a bot challenge, so with
//     HEARTH_FLARESOLVERR (FlareSolverr's /v1 address) the server asks
//     FlareSolverr where the API redirects and downloads that image itself.
//   - HEARTH_WALLPAPER_PEER: another Hearth (base URL) whose pool this host
//     mirrors, for hosts that cannot fetch themselves.
// HEARTH_WALLPAPER_KEEP (default 80) caps the pool; HEARTH_WALLPAPER_EVERY
// (default 20m) is how often it is topped up.
//
// GET/PUT /api/glass-tune keeps the liquid-glass tuning (设置 › 液态玻璃) on
// the server so every browser shows the same look; the page writes it to the
// other hosts too, like the theme.

import (
	"bytes"
	"crypto/sha1"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"math/rand"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

var (
	poolOnce         sync.Once
	poolMu           sync.Mutex
	poolName         = regexp.MustCompile(`^[0-9a-f]{16}\.(jpg|png|webp)$`)
	tuneMu           sync.Mutex
	poolHTTP         = &http.Client{Timeout: 40 * time.Second}
	errNoImg         = errors.New("not an image")
	poolFetch        = fetchIntoPool
	flareSessionOnce sync.Once
)

func poolDir() string { return filepath.Join(wallpaperDir(), "wallpapers") }

// poolFiles lists the pool, oldest first.
func poolFiles() []string {
	ents, err := os.ReadDir(poolDir())
	if err != nil {
		return nil
	}
	type f struct {
		name string
		t    time.Time
	}
	var fs []f
	for _, e := range ents {
		if !poolName.MatchString(e.Name()) {
			continue
		}
		if info, err := e.Info(); err == nil && info.Size() > 0 {
			fs = append(fs, f{e.Name(), info.ModTime()})
		}
	}
	sort.Slice(fs, func(i, j int) bool { return fs[i].t.Before(fs[j].t) })
	out := make([]string, len(fs))
	for i, x := range fs {
		out[i] = x.name
	}
	return out
}

// servePoolPick answers /api/wallpaper with a redirect to a random pool image;
// false when the pool is empty.
func servePoolPick(w http.ResponseWriter, r *http.Request) bool {
	names := poolFiles()
	if len(names) == 0 {
		return false
	}
	w.Header().Set("Cache-Control", "no-store")
	http.Redirect(w, r, "/api/wallpaper/pool/"+names[rand.Intn(len(names))], http.StatusFound)
	return true
}

func (h *handler) wallpaperPool(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	names := poolFiles()
	if names == nil {
		names = []string{}
	}
	_ = json.NewEncoder(w).Encode(map[string]any{"images": names})
}

func (h *handler) wallpaperPoolImage(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("name")
	if !poolName.MatchString(name) {
		http.NotFound(w, r)
		return
	}
	p := filepath.Join(poolDir(), name)
	if _, err := os.Stat(p); err != nil {
		http.NotFound(w, r)
		return
	}
	w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	http.ServeFile(w, r, p)
}

// startWallpaperPool runs the background top-up once per process.
func (h *handler) startWallpaperPool() {
	src := strings.TrimSpace(os.Getenv("HEARTH_WALLPAPER_FETCH"))
	peer := strings.TrimRight(strings.TrimSpace(os.Getenv("HEARTH_WALLPAPER_PEER")), "/")
	if src == "" && peer == "" {
		return
	}
	poolOnce.Do(func() {
		every := 20 * time.Minute
		if d, err := time.ParseDuration(os.Getenv("HEARTH_WALLPAPER_EVERY")); err == nil && d >= time.Minute {
			every = d
		}
		go func() {
			time.Sleep(5 * time.Second)
			for {
				h.topUpPool(src, peer)
				time.Sleep(every)
			}
		}()
	})
}

func poolKeep() int {
	if n, err := strconv.Atoi(os.Getenv("HEARTH_WALLPAPER_KEEP")); err == nil && n > 0 {
		return n
	}
	return 80
}

func (h *handler) topUpPool(src, peer string) {
	poolMu.Lock()
	defer poolMu.Unlock()
	if err := os.MkdirAll(poolDir(), 0o755); err != nil {
		return
	}
	added := 0
	if peer != "" {
		added += h.mirrorPeer(peer)
	}
	if src != "" {
		// A fresh pool fills quickly; afterwards a few new images per round.
		want := 3
		if len(poolFiles()) < 12 {
			want = 12
		}
		for i := 0; i < want; i++ {
			img, err := resolveRandom(src)
			if err == nil {
				err = poolFetch(img)
			}
			if err != nil {
				h.log.Warn("wallpaper pool fetch failed", "err", err.Error())
				break
			}
			added++
		}
	}
	names := poolFiles()
	for i := 0; i < len(names)-poolKeep(); i++ {
		os.Remove(filepath.Join(poolDir(), names[i]))
	}
	if added > 0 {
		h.log.Info("wallpaper pool topped up", "added", added, "size", len(poolFiles()))
	}
}

func (h *handler) mirrorPeer(peer string) int {
	resp, err := poolHTTP.Get(peer + "/api/wallpaper/pool")
	if err != nil {
		return 0
	}
	var list struct {
		Images []string `json:"images"`
	}
	err = json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&list)
	resp.Body.Close()
	if err != nil {
		return 0
	}
	n := 0
	for i := len(list.Images) - 1; i >= 0 && n < 30; i-- { // newest first
		name := list.Images[i]
		if !poolName.MatchString(name) {
			continue
		}
		dst := filepath.Join(poolDir(), name)
		if _, err := os.Stat(dst); err == nil {
			continue
		}
		if err := download(peer+"/api/wallpaper/pool/"+name, dst); err == nil {
			n++
		}
	}
	return n
}

// resolveRandom turns the random-image API into one image URL: through
// FlareSolverr when configured (the API answers bots with a challenge),
// else by asking the API directly without following its redirect.
func resolveRandom(src string) (string, error) {
	sep := "?"
	if strings.Contains(src, "?") {
		sep = "&"
	}
	u := src + sep + "_=" + strconv.FormatInt(time.Now().UnixNano(), 10)
	if fs := strings.TrimSpace(os.Getenv("HEARTH_FLARESOLVERR")); fs != "" {
		// One browser session for the pool's whole life: FlareSolverr then
		// skips starting Chrome for every image (seconds instead of a minute).
		req := map[string]any{"cmd": "request.get", "url": u, "maxTimeout": 60000, "session": "hearth-wallpaper"}
		body, _ := json.Marshal(req)
		cl := &http.Client{Timeout: 180 * time.Second}
		flareSessionOnce.Do(func() {
			b, _ := json.Marshal(map[string]any{"cmd": "sessions.create", "session": "hearth-wallpaper"})
			if r, err := cl.Post(fs, "application/json", bytes.NewReader(b)); err == nil {
				r.Body.Close()
			}
		})
		resp, err := cl.Post(fs, "application/json", bytes.NewReader(body))
		if err != nil {
			return "", err
		}
		defer resp.Body.Close()
		var out struct {
			Status   string `json:"status"`
			Message  string `json:"message"`
			Solution struct {
				URL string `json:"url"`
			} `json:"solution"`
		}
		if err := json.NewDecoder(io.LimitReader(resp.Body, 4<<20)).Decode(&out); err != nil {
			return "", err
		}
		if out.Status != "ok" || out.Solution.URL == "" || strings.HasPrefix(out.Solution.URL, strings.SplitN(src, "?", 2)[0]) {
			return "", errors.New("flaresolverr: " + out.Status + " " + out.Message)
		}
		return out.Solution.URL, nil
	}
	cl := &http.Client{Timeout: 20 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := cl.Get(u)
	if err != nil {
		return "", err
	}
	resp.Body.Close()
	if loc := resp.Header.Get("Location"); loc != "" {
		return loc, nil
	}
	return "", errors.New("random api: no redirect (" + resp.Status + ")")
}

func fetchIntoPool(url string) error {
	sum := sha1.Sum([]byte(url))
	base := hex.EncodeToString(sum[:])[:16]
	for _, ext := range []string{".jpg", ".png", ".webp"} {
		if _, err := os.Stat(filepath.Join(poolDir(), base+ext)); err == nil {
			return nil
		}
	}
	tmp := filepath.Join(poolDir(), base+".part")
	ext, err := downloadTyped(url, tmp)
	if err != nil {
		return err
	}
	return os.Rename(tmp, filepath.Join(poolDir(), base+ext))
}

func download(url, dst string) error {
	tmp := dst + ".part"
	if _, err := downloadTyped(url, tmp); err != nil {
		return err
	}
	return os.Rename(tmp, dst)
}

// downloadTyped saves an image and says which extension its type has.
func downloadTyped(url, dst string) (string, error) {
	resp, err := poolHTTP.Get(url)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", errors.New(resp.Status)
	}
	ct, _, _ := mime.ParseMediaType(resp.Header.Get("Content-Type"))
	ext := map[string]string{"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}[ct]
	if ext == "" {
		return "", errNoImg
	}
	f, err := os.Create(dst)
	if err != nil {
		return "", err
	}
	n, err := io.Copy(f, io.LimitReader(resp.Body, 25<<20))
	f.Close()
	if err != nil || n < 10<<10 {
		os.Remove(dst)
		if err == nil {
			err = errNoImg
		}
		return "", err
	}
	return ext, nil
}

func tunePath() string { return filepath.Join(wallpaperDir(), "glass-tune.json") }

func (h *handler) getGlassTune(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	tuneMu.Lock()
	b, err := os.ReadFile(tunePath())
	tuneMu.Unlock()
	if err != nil || !json.Valid(b) {
		_, _ = w.Write([]byte(`{"tune":null}`))
		return
	}
	_, _ = w.Write([]byte(`{"tune":`))
	_, _ = w.Write(b)
	_, _ = w.Write([]byte(`}`))
}

func (h *handler) putGlassTune(w http.ResponseWriter, r *http.Request) {
	b, err := io.ReadAll(io.LimitReader(r.Body, 16<<10))
	var obj map[string]any
	if err != nil || json.Unmarshal(b, &obj) != nil || obj == nil {
		http.Error(w, `{"error":"bad_tune"}`, http.StatusBadRequest)
		return
	}
	clean, _ := json.Marshal(obj)
	tuneMu.Lock()
	err = os.WriteFile(tunePath()+".part", clean, 0o644)
	if err == nil {
		err = os.Rename(tunePath()+".part", tunePath())
	}
	tuneMu.Unlock()
	if err != nil {
		http.Error(w, `{"error":"write_failed"}`, http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write([]byte(`{"ok":true}`))
}

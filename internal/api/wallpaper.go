package api

// Wallpaper (fork addition): GET /api/wallpaper serves the home screen
// background. Order: a file the user dropped into the data directory
// (wallpaper.jpg / .png / .webp), else today's Bing image cached in the data
// directory, else the newest cached Bing image, else 404 (the page then keeps
// its plain canvas). HEARTH_WALLPAPER=off turns it off; HEARTH_WALLPAPER=<url>
// uses that image instead of Bing.

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

var wallpaperMu sync.Mutex

func wallpaperDir() string {
	if d := os.Getenv("HEARTH_DATA_DIR"); d != "" {
		return d
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return "."
	}
	return filepath.Join(home, ".local", "share", "hearth")
}

// wallpaperSource (fork): GET /api/wallpaper/source tells the page which
// image URL to load straight in the browser (HEARTH_WALLPAPER_BROWSER, e.g.
// the same random-image API the Homepage dashboard uses). Such APIs often sit
// behind a bot challenge the server cannot pass, while the user's browser can.
// Empty means use /api/wallpaper.
func (h *handler) wallpaperSource(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	src := strings.TrimSpace(os.Getenv("HEARTH_WALLPAPER_BROWSER"))
	if len(poolFiles()) > 0 {
		src = "" // fork: a local pool wins, so the page never reaches the internet
	}
	_ = json.NewEncoder(w).Encode(map[string]string{"url": src})
}

func (h *handler) wallpaper(w http.ResponseWriter, r *http.Request) {
	mode := strings.TrimSpace(os.Getenv("HEARTH_WALLPAPER"))
	if strings.EqualFold(mode, "off") {
		http.NotFound(w, r)
		return
	}
	dir := wallpaperDir()
	for _, n := range []string{"wallpaper.jpg", "wallpaper.jpeg", "wallpaper.png", "wallpaper.webp"} {
		p := filepath.Join(dir, n)
		if st, err := os.Stat(p); err == nil && st.Mode().IsRegular() {
			w.Header().Set("Cache-Control", "no-cache")
			http.ServeFile(w, r, p)
			return
		}
	}
	if servePoolPick(w, r) {
		return
	}
	if os.Getenv("HEARTH_WALLPAPER_FETCH") != "" || os.Getenv("HEARTH_WALLPAPER_PEER") != "" {
		http.NotFound(w, r) // the pool is still filling; never fall back to Bing from the page
		return
	}
	day := time.Now().Format("20060102")
	cached := filepath.Join(dir, "wallpaper-cache-"+day+".jpg")
	if _, err := os.Stat(cached); err != nil {
		wallpaperMu.Lock()
		if _, err := os.Stat(cached); err != nil {
			if err := fetchWallpaper(mode, cached); err != nil {
				h.log.Warn("wallpaper fetch failed", "err", err.Error())
			} else {
				pruneWallpapers(dir, cached)
			}
		}
		wallpaperMu.Unlock()
	}
	if _, err := os.Stat(cached); err != nil {
		old, _ := filepath.Glob(filepath.Join(dir, "wallpaper-cache-*.jpg"))
		if len(old) == 0 {
			http.NotFound(w, r)
			return
		}
		sort.Strings(old)
		cached = old[len(old)-1]
	}
	w.Header().Set("Cache-Control", "public, max-age=3600")
	w.Header().Set("Content-Type", "image/jpeg")
	http.ServeFile(w, r, cached)
}

func fetchWallpaper(src, dst string) error {
	cl := &http.Client{Timeout: 20 * time.Second}
	url := src
	if url == "" {
		resp, err := cl.Get("https://cn.bing.com/HPImageArchive.aspx?format=js&idx=0&n=1&mkt=zh-CN")
		if err != nil {
			return err
		}
		defer resp.Body.Close()
		var meta struct {
			Images []struct {
				URL     string `json:"url"`
				URLBase string `json:"urlbase"`
			} `json:"images"`
		}
		if err := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&meta); err != nil {
			return err
		}
		if len(meta.Images) == 0 {
			return os.ErrNotExist
		}
		if b := meta.Images[0].URLBase; b != "" {
			url = "https://cn.bing.com" + b + "_1920x1080.jpg"
		} else {
			url = "https://cn.bing.com" + meta.Images[0].URL
		}
	}
	resp, err := cl.Get(url)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return os.ErrNotExist
	}
	if err := os.MkdirAll(filepath.Dir(dst), 0o700); err != nil {
		return err
	}
	tmp := dst + ".part"
	f, err := os.Create(tmp)
	if err != nil {
		return err
	}
	if _, err := io.Copy(f, io.LimitReader(resp.Body, 20<<20)); err != nil {
		f.Close()
		os.Remove(tmp)
		return err
	}
	f.Close()
	return os.Rename(tmp, dst)
}

// pruneWallpapers keeps the newest three cached images.
func pruneWallpapers(dir, keep string) {
	old, _ := filepath.Glob(filepath.Join(dir, "wallpaper-cache-*.jpg"))
	sort.Strings(old)
	for i := 0; i < len(old)-3; i++ {
		if old[i] != keep {
			os.Remove(old[i])
		}
	}
}

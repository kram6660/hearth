package api

import (
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Fork: the wallpaper comes from the local pool (a redirect to a cached,
// same-origin image) and the glass tuning round-trips through the server.
func TestWallpaperPoolAndGlassTune(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("HEARTH_DATA_DIR", dir)
	t.Setenv("HEARTH_WALLPAPER_BROWSER", "https://example.invalid/random")
	srv, _ := newServer(t)
	noFollow := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

	// Empty pool: the browser source is still offered.
	resp, _ := http.Get(srv.URL + "/api/wallpaper/source")
	b, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if !strings.Contains(string(b), "example.invalid") {
		t.Fatalf("source with empty pool = %s", b)
	}

	os.MkdirAll(filepath.Join(dir, "wallpapers"), 0o755)
	os.WriteFile(filepath.Join(dir, "wallpapers", "0123456789abcdef.jpg"), []byte(strings.Repeat("x", 100)), 0o644)
	os.WriteFile(filepath.Join(dir, "wallpapers", "evil.jpg"), []byte("x"), 0o644)

	resp, _ = http.Get(srv.URL + "/api/wallpaper/source")
	b, _ = io.ReadAll(resp.Body)
	resp.Body.Close()
	if strings.Contains(string(b), "example.invalid") {
		t.Fatalf("a filled pool must win over the browser source: %s", b)
	}
	resp, err := noFollow.Get(srv.URL + "/api/wallpaper")
	if err != nil || resp.StatusCode != http.StatusFound || resp.Header.Get("Location") != "/api/wallpaper/pool/0123456789abcdef.jpg" {
		t.Fatalf("wallpaper redirect: %v %v %q", err, resp.StatusCode, resp.Header.Get("Location"))
	}
	resp, _ = http.Get(srv.URL + "/api/wallpaper/pool/0123456789abcdef.jpg")
	if resp.StatusCode != 200 || !strings.Contains(resp.Header.Get("Cache-Control"), "immutable") {
		t.Fatalf("pool image: %d %q", resp.StatusCode, resp.Header.Get("Cache-Control"))
	}
	resp, _ = http.Get(srv.URL + "/api/wallpaper/pool/evil.jpg")
	if resp.StatusCode != 404 {
		t.Fatalf("names outside the pool pattern are not served: %d", resp.StatusCode)
	}
	resp, _ = http.Get(srv.URL + "/api/wallpaper/pool")
	b, _ = io.ReadAll(resp.Body)
	if string(b) != "{\"images\":[\"0123456789abcdef.jpg\"]}\n" {
		t.Fatalf("pool list = %s", b)
	}

	resp, _ = http.Get(srv.URL + "/api/glass-tune")
	b, _ = io.ReadAll(resp.Body)
	if string(b) != `{"tune":null}` {
		t.Fatalf("empty tune = %s", b)
	}
	req, _ := http.NewRequest("PUT", srv.URL+"/api/glass-tune", strings.NewReader(`{"opacity":0.5,"reflection":"crystal"}`))
	req.Header.Set("Content-Type", "application/json")
	resp, _ = http.DefaultClient.Do(req)
	if resp.StatusCode != 200 {
		t.Fatalf("put tune: %d", resp.StatusCode)
	}
	resp, _ = http.Get(srv.URL + "/api/glass-tune")
	b, _ = io.ReadAll(resp.Body)
	if string(b) != `{"tune":{"opacity":0.5,"reflection":"crystal"}}` {
		t.Fatalf("tune = %s", b)
	}
}

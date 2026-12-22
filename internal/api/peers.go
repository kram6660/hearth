package api

// Peers (fork addition): GET /api/peers lists the Hearth hosts shown as tabs
// above the board, so one page reaches every machine. HEARTH_PEERS holds them
// as "name=url" pairs separated by commas, the same on every host
// ("N3150=http://10.126.126.123:7700/,N100=http://10.126.126.7:7700/").
// `self` is the index of this machine's own entry: the one whose host is one
// of this machine's addresses, -1 when none is.

import (
	"encoding/json"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
)

// Peer is one Hearth host.
type Peer struct {
	Name string `json:"name"`
	URL  string `json:"url"`
}

// ParsePeers reads HEARTH_PEERS. Entries without a name or an http(s) URL
// are skipped; a URL is kept as its origin with a trailing slash.
func ParsePeers(raw string) []Peer {
	out := []Peer{}
	seen := map[string]bool{}
	for _, part := range strings.Split(raw, ",") {
		name, addr, ok := strings.Cut(strings.TrimSpace(part), "=")
		name, addr = strings.TrimSpace(name), strings.TrimSpace(addr)
		if !ok || name == "" || addr == "" {
			continue
		}
		u, err := url.Parse(addr)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
			continue
		}
		origin := u.Scheme + "://" + u.Host + "/"
		if seen[origin] {
			continue
		}
		seen[origin] = true
		out = append(out, Peer{Name: name, URL: origin})
	}
	return out
}

// SelfIndex is the index of the first peer whose host is one of addrs, or -1.
func SelfIndex(peers []Peer, addrs []net.IP) int {
	for i, p := range peers {
		u, err := url.Parse(p.URL)
		if err != nil {
			continue
		}
		ip := net.ParseIP(u.Hostname())
		if ip == nil {
			continue
		}
		for _, a := range addrs {
			if a.Equal(ip) {
				return i
			}
		}
	}
	return -1
}

func localIPs() []net.IP {
	addrs, err := net.InterfaceAddrs()
	if err != nil {
		return nil
	}
	out := make([]net.IP, 0, len(addrs))
	for _, a := range addrs {
		if n, ok := a.(*net.IPNet); ok {
			out = append(out, n.IP)
		}
	}
	return out
}

func (h *handler) peers(w http.ResponseWriter, r *http.Request) {
	list := ParsePeers(os.Getenv("HEARTH_PEERS"))
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(map[string]any{"peers": list, "self": SelfIndex(list, localIPs())})
}

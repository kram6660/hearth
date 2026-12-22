package api

// Gateway (fork addition): /h/{peer}/api/... forwards to that Hearth host's
// own /api/... (HEARTH_PEERS), so one page talks to every host through the
// host it was opened at: the page's CSP keeps the browser to its own origin,
// and the device may only reach this host. The request was already checked by
// guard here (same-origin, JSON body); the browser's origin headers are
// dropped on the way out, so the peer takes it as a call from a program,
// which its guard lets through. Server-sent events pass through unbuffered.

import (
	"encoding/json"
	"net/http"
	"net/http/httputil"
	"net/url"
	"os"
	"strings"
	"time"
)

// gatewayTarget is where a gateway request goes: the peer's origin joined
// with the part of the path after /h/{peer}. Only /api/ paths are forwarded.
func gatewayTarget(peers []Peer, name, rest string) (*url.URL, bool) {
	if !strings.HasPrefix(rest, "/api/") || strings.Contains(rest, "/../") || strings.HasSuffix(rest, "/..") {
		return nil, false
	}
	for _, p := range peers {
		if p.Name != name {
			continue
		}
		u, err := url.Parse(p.URL)
		if err != nil {
			return nil, false
		}
		u.Path = rest
		return u, true
	}
	return nil, false
}

var gatewayTransport = &http.Transport{
	Proxy:                 nil,
	MaxIdleConnsPerHost:   8,
	IdleConnTimeout:       90 * time.Second,
	ResponseHeaderTimeout: 20 * time.Second,
	TLSHandshakeTimeout:   10 * time.Second,
}

func gatewayError(w http.ResponseWriter, status int, code, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]any{"error": map[string]string{"code": code, "message": msg, "fix_hint": "检查这台主机是否在线"}})
}

func (h *handler) gateway(w http.ResponseWriter, r *http.Request) {
	name := r.PathValue("peer")
	rest := "/" + r.PathValue("rest")
	target, ok := gatewayTarget(ParsePeers(os.Getenv("HEARTH_PEERS")), name, rest)
	if !ok {
		gatewayError(w, http.StatusNotFound, "not_found", "没有这台主机："+name)
		return
	}
	proxy := &httputil.ReverseProxy{
		Transport:     gatewayTransport,
		FlushInterval: -1,
		Rewrite: func(pr *httputil.ProxyRequest) {
			pr.Out.URL.Scheme = target.Scheme
			pr.Out.URL.Host = target.Host
			pr.Out.URL.Path = target.Path
			pr.Out.URL.RawPath = ""
			pr.Out.URL.RawQuery = pr.In.URL.RawQuery
			pr.Out.Host = target.Host
			for _, k := range []string{"Origin", "Referer", "Cookie", "Sec-Fetch-Site", "Sec-Fetch-Mode", "Sec-Fetch-Dest", "Sec-Fetch-User"} {
				pr.Out.Header.Del(k)
			}
		},
		ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
			gatewayError(w, http.StatusBadGateway, "peer_unreachable", name+" 连不上")
		},
	}
	proxy.ServeHTTP(w, r)
}

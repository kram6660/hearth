package api

import (
	"fmt"
	"math/rand"
	"net"
	"strings"
	"testing"
)

func TestParsePeers(t *testing.T) {
	got := ParsePeers(" N3150 = http://10.126.126.123:7700 ,N100=http://10.126.126.7:7700/x, bad, =http://a/, x=ftp://b/, N3150b=http://10.126.126.123:7700/")
	want := []Peer{{Name: "N3150", URL: "http://10.126.126.123:7700/"}, {Name: "N100", URL: "http://10.126.126.7:7700/"}}
	if fmt.Sprint(got) != fmt.Sprint(want) {
		t.Fatalf("got %v want %v", got, want)
	}
	if len(ParsePeers("")) != 0 {
		t.Fatal("empty")
	}
}

// Property: whatever the input, every parsed peer has a name and an http(s)
// origin URL ending in "/", and no origin appears twice.
func TestParsePeersProperty(t *testing.T) {
	r := rand.New(rand.NewSource(20261222))
	parts := []string{"A=http://10.0.0.1:7700", "B=https://h.example/", "=http://x/", "C=", "D=ftp://y/", "garbage", " E = http://10.0.0.1:7700/p ", "F=http://[fe80::1]:7700/"}
	for i := 0; i < 500; i++ {
		n := r.Intn(8)
		var in []string
		for j := 0; j < n; j++ {
			in = append(in, parts[r.Intn(len(parts))])
		}
		got := ParsePeers(strings.Join(in, ","))
		seen := map[string]bool{}
		for _, p := range got {
			if p.Name == "" || !(strings.HasPrefix(p.URL, "http://") || strings.HasPrefix(p.URL, "https://")) || !strings.HasSuffix(p.URL, "/") {
				t.Fatalf("bad peer %v from %q", p, in)
			}
			if seen[p.URL] {
				t.Fatalf("duplicate %v from %q", p, in)
			}
			seen[p.URL] = true
		}
	}
}

func TestSelfIndex(t *testing.T) {
	peers := ParsePeers("A=http://10.126.126.123:7700,B=http://10.126.126.7:7700,C=http://n100:7700")
	if got := SelfIndex(peers, []net.IP{net.ParseIP("127.0.0.1"), net.ParseIP("10.126.126.7")}); got != 1 {
		t.Fatalf("got %d", got)
	}
	if got := SelfIndex(peers, []net.IP{net.ParseIP("192.168.1.2")}); got != -1 {
		t.Fatalf("got %d", got)
	}
}

func TestGatewayTarget(t *testing.T) {
	peers := ParsePeers("A=http://10.0.0.1:7700,B=http://10.0.0.2:7700")
	u, ok := gatewayTarget(peers, "B", "/api/ui/apps")
	if !ok || u.String() != "http://10.0.0.2:7700/api/ui/apps" {
		t.Fatalf("got %v %v", u, ok)
	}
	for _, c := range []struct{ name, rest string }{{"C", "/api/x"}, {"A", "/w/x"}, {"A", "/"}, {"A", "/api/../x"}, {"A", "/apix"}} {
		if _, ok := gatewayTarget(peers, c.name, c.rest); ok {
			t.Fatalf("%v should be refused", c)
		}
	}
}

// Property: a forwarded request always lands on a configured peer's host,
// under /api/, with no way out through dot segments.
func TestGatewayTargetProperty(t *testing.T) {
	r := rand.New(rand.NewSource(20261222))
	peers := ParsePeers("A=http://10.0.0.1:7700,B=http://10.0.0.2:7700")
	hosts := map[string]bool{"10.0.0.1:7700": true, "10.0.0.2:7700": true}
	segs := []string{"api", "ui", "apps", "..", ".", "w", "events", "x%2F..", ""}
	for i := 0; i < 1000; i++ {
		var parts []string
		for j := r.Intn(5); j >= 0; j-- {
			parts = append(parts, segs[r.Intn(len(segs))])
		}
		rest := "/" + strings.Join(parts, "/")
		name := []string{"A", "B", "C"}[r.Intn(3)]
		u, ok := gatewayTarget(peers, name, rest)
		if !ok {
			continue
		}
		if !hosts[u.Host] || !strings.HasPrefix(u.Path, "/api/") || strings.Contains(u.Path, "/../") || strings.HasSuffix(u.Path, "/..") {
			t.Fatalf("bad target %v for %s %s", u, name, rest)
		}
	}
}

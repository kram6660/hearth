package api

// EasyTier (fork addition): GET /api/easytier shows this machine's EasyTier
// network the way the official client does: the local node (network name,
// virtual IP, NAT, public IP, version) and every peer in the network with its
// IP, route, tunnel, latency, loss, traffic and version. It asks the local
// easytier-cli (`-o json node|peer|route`) and never passes on the node's
// config, which holds the network secret.

import (
	"context"
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"
)

// EtNode is the local node.
type EtNode struct {
	Hostname   string   `json:"hostname"`
	IPv4       string   `json:"ipv4"`
	Network    string   `json:"network"`
	Version    string   `json:"version"`
	PeerID     string   `json:"peer_id"`
	NAT        string   `json:"nat"`
	PublicIPs  []string `json:"public_ips"`
	Listeners  []string `json:"listeners"`
	ProxyCIDRs []string `json:"proxy_cidrs"`
	RPCPortal  string   `json:"rpc_portal,omitempty"`
}

// EtPeer is one row of the peer table.
type EtPeer struct {
	ID        string   `json:"id"`
	Hostname  string   `json:"hostname"`
	IPv4      string   `json:"ipv4"`
	CIDR      string   `json:"cidr"`
	Cost      string   `json:"cost"`   // Local, p2p, relay(n)
	Tunnel    string   `json:"tunnel"` // tcp, udp, ...
	LatencyMs *float64 `json:"latency_ms"`
	Loss      string   `json:"loss"`
	Rx        string   `json:"rx"`
	Tx        string   `json:"tx"`
	NAT       string   `json:"nat"`
	Version   string   `json:"version"`
	NextHop   string   `json:"next_hop,omitempty"`
	Local     bool     `json:"local"`
}

// EtState is the answer.
type EtState struct {
	Available bool     `json:"available"`
	Error     string   `json:"error,omitempty"`
	Node      *EtNode  `json:"node,omitempty"`
	Peers     []EtPeer `json:"peers"`
	At        int64    `json:"at"`
}

var natNames = map[int]string{0: "Unknown", 1: "OpenInternet", 2: "NoPAT", 3: "FullCone", 4: "Restricted", 5: "PortRestricted", 6: "Symmetric", 7: "SymUdpFirewall", 8: "SymmetricEasyInc", 9: "SymmetricEasyDec"}

// natOf reads udp_nat_type, a number before EasyTier 2.7 and its name since.
func natOf(raw json.RawMessage) string {
	var n int
	if json.Unmarshal(raw, &n) == nil {
		return NATName(n)
	}
	var s string
	if json.Unmarshal(raw, &s) == nil && s != "" {
		return s
	}
	return "Unknown"
}

// NATName names an EasyTier udp_nat_type number.
func NATName(n int) string {
	if s, ok := natNames[n]; ok {
		return s
	}
	return "Unknown"
}

var netNameRe = regexp.MustCompile(`(?m)^\s*network_name\s*=\s*"([^"]*)"`)

// NetworkName reads network_name from a node config, and nothing else of it.
func NetworkName(config string) string {
	if m := netNameRe.FindStringSubmatch(config); m != nil {
		return m[1]
	}
	return ""
}

// ParseEtNode turns `easytier-cli -o json node` into an EtNode (no config, no secret).
func ParseEtNode(raw []byte) (*EtNode, error) {
	var n struct {
		PeerID     json.Number `json:"peer_id"`
		IPv4       string      `json:"ipv4_addr"`
		Hostname   string      `json:"hostname"`
		Version    string      `json:"version"`
		Config     string      `json:"config"`
		Listeners  []string    `json:"listeners"`
		ProxyCIDRs []string    `json:"proxy_cidrs"`
		Stun       struct {
			UDP      json.RawMessage `json:"udp_nat_type"`
			PublicIP []string        `json:"public_ip"`
		} `json:"stun_info"`
	}
	if err := json.Unmarshal(raw, &n); err != nil {
		return nil, err
	}
	out := &EtNode{
		Hostname: n.Hostname, IPv4: n.IPv4, Version: n.Version, PeerID: n.PeerID.String(),
		Network: NetworkName(n.Config), NAT: natOf(n.Stun.UDP),
		PublicIPs: nonNil(n.Stun.PublicIP), ProxyCIDRs: nonNil(n.ProxyCIDRs),
	}
	for _, l := range n.Listeners {
		if !strings.HasPrefix(l, "ring://") {
			out.Listeners = append(out.Listeners, l)
		}
	}
	out.Listeners = nonNil(out.Listeners)
	return out, nil
}

func nonNil(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

// ParseEtPeers turns `easytier-cli -o json peer` (and optionally `route`, for
// the next hop of relayed peers) into rows: the local node first, then direct
// peers by latency, then relayed ones by latency, unknown latency last.
func ParseEtPeers(peerRaw, routeRaw []byte) ([]EtPeer, error) {
	var rows []struct {
		CIDR, IPv4, Hostname, Cost, Version string
		Lat                                 string `json:"lat_ms"`
		Loss                                string `json:"loss_rate"`
		Rx                                  string `json:"rx_bytes"`
		Tx                                  string `json:"tx_bytes"`
		Tunnel                              string `json:"tunnel_proto"`
		NAT                                 string `json:"nat_type"`
		ID                                  string `json:"id"`
	}
	if err := json.Unmarshal(peerRaw, &rows); err != nil {
		return nil, err
	}
	hops := map[string]string{}
	if len(routeRaw) > 0 {
		var rs []struct {
			Hostname string `json:"hostname"`
			Next     string `json:"next_hop_hostname"`
		}
		if json.Unmarshal(routeRaw, &rs) == nil {
			for _, r := range rs {
				if r.Next != "" && r.Next != "DIRECT" && r.Next != "Local" {
					hops[r.Hostname] = r.Next
				}
			}
		}
	}
	dash := func(s string) string {
		if strings.TrimSpace(s) == "-" {
			return ""
		}
		return strings.TrimSpace(s)
	}
	out := make([]EtPeer, 0, len(rows))
	for _, r := range rows {
		p := EtPeer{ID: r.ID, Hostname: r.Hostname, IPv4: r.IPv4, CIDR: r.CIDR, Cost: r.Cost, Tunnel: dash(r.Tunnel),
			Loss: dash(r.Loss), Rx: dash(r.Rx), Tx: dash(r.Tx), NAT: r.NAT, Version: r.Version, Local: r.Cost == "Local", NextHop: hops[r.Hostname]}
		if v, err := strconv.ParseFloat(strings.TrimSpace(r.Lat), 64); err == nil && v >= 0 {
			p.LatencyMs = &v
		}
		out = append(out, p)
	}
	rank := func(p EtPeer) int {
		switch {
		case p.Local:
			return 0
		case p.Cost == "p2p":
			return 1
		default:
			return 2
		}
	}
	sort.SliceStable(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if rank(a) != rank(b) {
			return rank(a) < rank(b)
		}
		if (a.LatencyMs == nil) != (b.LatencyMs == nil) {
			return a.LatencyMs != nil
		}
		if a.LatencyMs != nil && *a.LatencyMs != *b.LatencyMs {
			return *a.LatencyMs < *b.LatencyMs
		}
		return a.Hostname < b.Hostname
	})
	return out, nil
}

func easytierCLI() string {
	if p := os.Getenv("HEARTH_EASYTIER_CLI"); p != "" {
		return p
	}
	if p, err := exec.LookPath("easytier-cli"); err == nil {
		return p
	}
	for _, p := range []string{"/usr/local/bin/easytier-cli", "/usr/sbin/easytier-cli", "/usr/bin/easytier-cli", "/opt/easytier/easytier-cli"} {
		if st, err := os.Stat(p); err == nil && !st.IsDir() {
			return p
		}
	}
	return ""
}

func runCLI(ctx context.Context, cli string, args ...string) ([]byte, error) {
	full := []string{"-o", "json"}
	if rpc := os.Getenv("HEARTH_EASYTIER_RPC"); rpc != "" {
		full = append(full, "-p", rpc)
	}
	return exec.CommandContext(ctx, cli, append(full, args...)...).Output()
}

func (h *handler) easytier(w http.ResponseWriter, r *http.Request) {
	st := EtState{Peers: []EtPeer{}, At: time.Now().Unix()}
	cli := easytierCLI()
	if cli == "" {
		st.Error = "这台主机没有找到 easytier-cli"
		writeEtJSON(w, st)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 4*time.Second)
	defer cancel()
	type res struct {
		b   []byte
		err error
	}
	nodeC, peerC, routeC := make(chan res, 1), make(chan res, 1), make(chan res, 1)
	go func() { b, e := runCLI(ctx, cli, "node"); nodeC <- res{b, e} }()
	go func() { b, e := runCLI(ctx, cli, "peer"); peerC <- res{b, e} }()
	go func() { b, e := runCLI(ctx, cli, "route"); routeC <- res{b, e} }()
	nr, pr, rr := <-nodeC, <-peerC, <-routeC
	if pr.err != nil {
		st.Error = "easytier-cli 没有回应（easytier-core 是否在运行？）"
		writeEtJSON(w, st)
		return
	}
	peers, err := ParseEtPeers(pr.b, rr.b)
	if err != nil {
		st.Error = "无法解析 easytier-cli 的输出"
		writeEtJSON(w, st)
		return
	}
	st.Available, st.Peers = true, peers
	if nr.err == nil {
		if n, err := ParseEtNode(nr.b); err == nil {
			st.Node = n
		}
	}
	writeEtJSON(w, st)
}

func writeEtJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(v)
}

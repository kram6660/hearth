package api

import (
	"encoding/json"
	"math/rand"
	"strings"
	"testing"
)

const etNode = `{"peer_id":1535347948,"ipv4_addr":"10.126.126.7/24","proxy_cidrs":[],"hostname":"n100","stun_info":{"udp_nat_type":4,"tcp_nat_type":0,"public_ip":["117.0.0.1"]},"listeners":["ring://x","tcp://0.0.0.0:11010"],"config":"hostname = \"n100\"\n[network_identity]\nnetwork_name = \"motto\"\nnetwork_secret = \"TOPSECRET\"\n","version":"2.6.4"}`

const etPeers = `[
{"cidr":"10.126.126.7/24","ipv4":"10.126.126.7","hostname":"n100","cost":"Local","lat_ms":"-","loss_rate":"-","rx_bytes":"-","tx_bytes":"-","tunnel_proto":"-","nat_type":"Restricted","id":"1","version":"2.6.4"},
{"cidr":"","ipv4":"","hostname":"PublicServer","cost":"relay(2)","lat_ms":"231.00","loss_rate":"0.0%","rx_bytes":"0 B","tx_bytes":"0 B","tunnel_proto":"","nat_type":"PortRestricted","id":"2","version":"2.7.1"},
{"cidr":"10.126.126.5/24","ipv4":"10.126.126.5","hostname":"pve_N6000","cost":"p2p","lat_ms":"6.24","loss_rate":"0.0%","rx_bytes":"2 MB","tx_bytes":"49 MB","tunnel_proto":"udp","nat_type":"PortRestricted","id":"3","version":"2.7.0"},
{"cidr":"10.126.126.2/24","ipv4":"10.126.126.2","hostname":"jdc-router","cost":"p2p","lat_ms":"0.57","loss_rate":"0.0%","rx_bytes":"28 MB","tx_bytes":"39 MB","tunnel_proto":"tcp","nat_type":"PortRestricted","id":"4","version":"2.5.0"}]`

const etRoute = `[{"hostname":"PublicServer","next_hop_hostname":"jdc-router"},{"hostname":"jdc-router","next_hop_hostname":"DIRECT"}]`

func TestEtNodeNeverLeaksSecret(t *testing.T) {
	n, err := ParseEtNode([]byte(etNode))
	if err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(n)
	if strings.Contains(string(b), "TOPSECRET") || strings.Contains(string(b), "network_secret") {
		t.Fatalf("secret leaked: %s", b)
	}
	if n.Network != "motto" || n.NAT != "Restricted" || n.IPv4 != "10.126.126.7/24" || len(n.Listeners) != 1 {
		t.Fatalf("node %+v", n)
	}
}

func TestEtPeersOrder(t *testing.T) {
	ps, err := ParseEtPeers([]byte(etPeers), []byte(etRoute))
	if err != nil {
		t.Fatal(err)
	}
	got := []string{}
	for _, p := range ps {
		got = append(got, p.Hostname)
	}
	if strings.Join(got, ",") != "n100,jdc-router,pve_N6000,PublicServer" {
		t.Fatalf("order %v", got)
	}
	if ps[0].LatencyMs != nil || ps[0].Tunnel != "" || !ps[0].Local {
		t.Fatalf("local %+v", ps[0])
	}
	if ps[3].NextHop != "jdc-router" {
		t.Fatalf("hop %+v", ps[3])
	}
}

// Property: whatever the rows, Local comes first, every p2p row before every
// relayed one, and inside each group latency never decreases (unknown last).
func TestEtPeersOrderProperty(t *testing.T) {
	r := rand.New(rand.NewSource(20261222))
	costs := []string{"p2p", "relay(2)", "relay(3)"}
	lats := []string{"-", "0.5", "1", "12.3", "231", "x"}
	for run := 0; run < 500; run++ {
		var rows []map[string]string
		n := r.Intn(12)
		for i := 0; i < n; i++ {
			rows = append(rows, map[string]string{"hostname": string(rune('a' + r.Intn(26))), "cost": costs[r.Intn(3)], "lat_ms": lats[r.Intn(len(lats))]})
		}
		if r.Intn(2) == 0 {
			rows = append(rows, map[string]string{"hostname": "self", "cost": "Local", "lat_ms": "-"})
		}
		b, _ := json.Marshal(rows)
		ps, err := ParseEtPeers(b, nil)
		if err != nil || len(ps) != len(rows) {
			t.Fatalf("seed run %d: %v %d", run, err, len(ps))
		}
		grp := func(p EtPeer) int {
			if p.Local {
				return 0
			}
			if p.Cost == "p2p" {
				return 1
			}
			return 2
		}
		for i := 1; i < len(ps); i++ {
			a, b := ps[i-1], ps[i]
			if grp(a) > grp(b) {
				t.Fatalf("run %d group order %v", run, ps)
			}
			if grp(a) == grp(b) {
				if a.LatencyMs == nil && b.LatencyMs != nil {
					t.Fatalf("run %d unknown before known", run)
				}
				if a.LatencyMs != nil && b.LatencyMs != nil && *a.LatencyMs > *b.LatencyMs {
					t.Fatalf("run %d latency order", run)
				}
			}
		}
	}
}

func TestNetworkNameOnly(t *testing.T) {
	if NetworkName("a = 1\nnetwork_name = \"x y\"\nnetwork_secret = \"s\"") != "x y" || NetworkName("") != "" {
		t.Fatal("network name")
	}
	if NATName(99) != "Unknown" || NATName(3) != "FullCone" {
		t.Fatal("nat")
	}
}

func TestEtNodeNATStringForm(t *testing.T) {
	n, err := ParseEtNode([]byte(`{"peer_id":1,"ipv4_addr":"10.0.0.5/24","hostname":"x","stun_info":{"udp_nat_type":"PortRestricted","public_ip":["1.2.3.4"]},"config":"network_name = \"m\"\nnetwork_secret = \"S\""}`))
	if err != nil || n.NAT != "PortRestricted" || n.Network != "m" {
		t.Fatalf("%v %+v", err, n)
	}
}

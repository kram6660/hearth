package service

import (
	"net/http"
	"testing"
)

func TestSelfSignedOK(t *testing.T) {
	if selfSignedOK(nil, "http") != nil {
		t.Fatal("plain http keeps the client's transport")
	}
	tr := selfSignedOK(nil, "https")
	if tr == nil || tr.TLSClientConfig == nil || !tr.TLSClientConfig.InsecureSkipVerify {
		t.Fatal("https gets a transport that accepts a self-signed certificate")
	}
	if http.DefaultTransport.(*http.Transport).TLSClientConfig != nil && http.DefaultTransport.(*http.Transport).TLSClientConfig.InsecureSkipVerify {
		t.Fatal("the default transport must not change")
	}
	type custom struct{ http.RoundTripper }
	if selfSignedOK(custom{}, "https") != nil {
		t.Fatal("a test's own round tripper is kept")
	}
}

package main

import (
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestHealthURL(t *testing.T) {
	for addr, want := range map[string]string{
		":8080":           "http://127.0.0.1:8080/api/health",
		"0.0.0.0:9000":    "http://127.0.0.1:9000/api/health",
		"[::]:8080":       "http://127.0.0.1:8080/api/health",
		"127.0.0.1:18080": "http://127.0.0.1:18080/api/health",
		"nonsense":        "http://127.0.0.1:8080/api/health",
	} {
		if got := healthURL(addr); got != want {
			t.Errorf("healthURL(%q) = %q, want %q", addr, got, want)
		}
	}
}

func TestHealthcheckPassesOnAHealthyServerAndFailsOtherwise(t *testing.T) {
	ok := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.Write([]byte("{}")) }))
	defer ok.Close()
	if err := healthcheck(ok.Listener.Addr().String()); err != nil {
		t.Fatalf("healthy server: %v", err)
	}
	broken := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { http.Error(w, "no", 500) }))
	defer broken.Close()
	if err := healthcheck(broken.Listener.Addr().String()); err == nil {
		t.Fatal("a 500 must fail the check")
	}
	l, _ := net.Listen("tcp", "127.0.0.1:0")
	addr := l.Addr().String()
	l.Close() // nothing listening now
	if err := healthcheck(addr); err == nil {
		t.Fatal("no server must fail the check")
	}
}

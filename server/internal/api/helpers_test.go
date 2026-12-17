package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/ifeelsam/fitness/server/internal/auth"
	"github.com/ifeelsam/fitness/server/internal/db"
	"github.com/ifeelsam/fitness/server/migrations"
)

func init() { auth.Iterations = 1000 }

type clock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *clock) now() time.Time { c.mu.Lock(); defer c.mu.Unlock(); return c.t }
func (c *clock) advance(d time.Duration) {
	c.mu.Lock()
	c.t = c.t.Add(d)
	c.mu.Unlock()
}

type env struct {
	t   *testing.T
	srv *httptest.Server
	clk *clock
	s   *Server
}

// newEnv starts a server on an in-memory database. `configure` sets fields on the Server before it starts.
func newEnv(t *testing.T, configure ...func(*Server)) *env {
	t.Helper()
	d, err := db.Open(":memory:", migrations.FS)
	if err != nil {
		t.Fatal(err)
	}
	clk := &clock{t: time.Date(2026, 12, 15, 9, 0, 0, 0, time.UTC)}
	s := &Server{Version: "test", PublicURL: "https://fit.example.com/", DB: d, Now: clk.now}
	for _, c := range configure {
		c(s)
	}
	srv := httptest.NewServer(s.Handler())
	t.Cleanup(func() { srv.Close(); d.Close() })
	return &env{t: t, srv: srv, clk: clk, s: s}
}

// call makes a request and decodes a JSON reply into out (if not nil). It returns the status code.
func (e *env) call(method, path, token string, body, out any) int {
	e.t.Helper()
	var rd *bytes.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	} else {
		rd = bytes.NewReader(nil)
	}
	req, _ := http.NewRequest(method, e.srv.URL+path, rd)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		e.t.Fatal(err)
	}
	defer res.Body.Close()
	if out != nil {
		json.NewDecoder(res.Body).Decode(out)
	}
	return res.StatusCode
}

type errBody struct{ Error, Message string }

func (e *env) code(method, path, token string, body any) (int, string) {
	e.t.Helper()
	var b errBody
	st := e.call(method, path, token, body, &b)
	return st, b.Error
}

func creds(name, pw, device string) map[string]string {
	return map[string]string{"name": name, "password": pw, "device_name": device}
}

// setup creates the admin and returns their token.
func (e *env) setup() string {
	e.t.Helper()
	var s Session
	if st := e.call("POST", "/api/setup", "", creds("sam", "hunter2hunter2", "Pixel"), &s); st != 200 {
		e.t.Fatalf("setup status %d", st)
	}
	return s.Token
}

// member creates a member through an invite and returns their token.
func (e *env) member(adminToken, name string) string {
	e.t.Helper()
	var inv InviteCreated
	if st := e.call("POST", "/api/invites", adminToken, nil, &inv); st != 201 {
		e.t.Fatalf("invite status %d", st)
	}
	var s Session
	body := map[string]string{"invite_token": inv.Token, "name": name, "password": "password-" + name, "device_name": name + "'s phone"}
	if st := e.call("POST", "/api/invites/accept", "", body, &s); st != 200 {
		e.t.Fatalf("accept status %d", st)
	}
	return s.Token
}

package web

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

var files = fstest.MapFS{
	"index.html":      {Data: []byte("<html><head></head>dashboard</html>")},
	"assets/app-1.js": {Data: []byte("console.log(1)")},
	"favicon.ico":     {Data: []byte("icon")},
}

func noInvites(context.Context, string) string { return "" }

func get(h http.Handler, method, path string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest(method, path, nil))
	return w
}

func body(w *httptest.ResponseRecorder) string { b, _ := io.ReadAll(w.Body); return string(b) }

func apiStub() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.Write([]byte("api:" + r.URL.Path)) })
}

func TestRoutesApiToTheApiAndEverythingElseToTheDashboard(t *testing.T) {
	h := mount(apiStub(), files, noInvites)
	if got := body(get(h, "GET", "/api/health")); got != "api:/api/health" {
		t.Fatalf("api: %q", got)
	}
	if got := body(get(h, "GET", "/")); !strings.Contains(got, "dashboard") {
		t.Fatalf("root: %q", got)
	}
	if got := body(get(h, "GET", "/assets/app-1.js")); got != "console.log(1)" {
		t.Fatalf("asset: %q", got)
	}
}

func TestPagesThatAreNotFilesGetTheDashboardSoLinksAndReloadsWork(t *testing.T) {
	h := mount(apiStub(), files, noInvites)
	for _, p := range []string{"/invite/abc123", "/history", "/some/deep/page"} {
		w := get(h, "GET", p)
		if w.Code != 200 || !strings.Contains(body(w), "dashboard") {
			t.Errorf("%s: %d", p, w.Code)
		}
	}
	if w := get(h, "GET", "/assets/missing.js"); w.Code != 404 {
		t.Errorf("a missing asset should be 404, not the page: %d", w.Code)
	}
}

func TestSecurityHeadersAreOnEveryDashboardResponse(t *testing.T) {
	h := mount(apiStub(), files, noInvites)
	for _, p := range []string{"/", "/invite/xyz", "/assets/app-1.js", "/assets/missing.js"} {
		w := get(h, "GET", p)
		csp := w.Header().Get("Content-Security-Policy")
		if !strings.Contains(csp, "default-src 'self'") || !strings.Contains(csp, "frame-ancestors 'none'") {
			t.Errorf("%s: CSP %q", p, csp)
		}
		if w.Header().Get("Referrer-Policy") != "no-referrer" || w.Header().Get("X-Content-Type-Options") != "nosniff" || w.Header().Get("X-Frame-Options") != "DENY" {
			t.Errorf("%s: missing headers %v", p, w.Header())
		}
	}
}

func TestCaching(t *testing.T) {
	h := mount(apiStub(), files, noInvites)
	if got := get(h, "GET", "/assets/app-1.js").Header().Get("Cache-Control"); !strings.Contains(got, "immutable") {
		t.Errorf("hashed assets should be cached: %q", got)
	}
	if got := get(h, "GET", "/").Header().Get("Cache-Control"); got != "no-cache" {
		t.Errorf("the page itself must not be cached: %q", got)
	}
}

func TestOnlyReadsAreAllowed(t *testing.T) {
	h := mount(apiStub(), files, noInvites)
	if w := get(h, "POST", "/"); w.Code != 405 {
		t.Errorf("POST /: %d", w.Code)
	}
	if w := get(h, "HEAD", "/"); w.Code != 200 {
		t.Errorf("HEAD /: %d", w.Code)
	}
}

func TestShowsAHelpfulPageWhenTheDashboardWasNotBuilt(t *testing.T) {
	h := mount(apiStub(), fstest.MapFS{}, noInvites)
	w := get(h, "GET", "/")
	if w.Code != 200 || !strings.Contains(body(w), "pnpm --filter @fitness/web embed") {
		t.Fatalf("%d %q", w.Code, body(w))
	}
}

func TestDoesNotServeAFileFromOutsideTheFolder(t *testing.T) {
	h := mount(apiStub(), files, noInvites)
	for _, p := range []string{"/../go.mod", "/%2e%2e/go.mod", "/assets/../../etc/passwd"} {
		w := get(h, "GET", p)
		if strings.Contains(body(w), "module ") || strings.Contains(body(w), "root:") {
			t.Errorf("%s leaked a file", p)
		}
	}
}

func TestLinkPreviews(t *testing.T) {
	h := mount(apiStub(), files, func(_ context.Context, token string) string {
		return map[string]string{"good": "Sam", "odd": `"><script>x</script>`}[token]
	})
	for path, want := range map[string][]string{
		"/":                 {`content="Kaizen"`, `content="http://example.com/og.jpg"`},
		"/invite/good":      {`content="Sam invited you to Kaizen"`, `content="http://example.com/og-invite.jpg"`},
		"/invite/used-or-x": {`content="You’re invited to Kaizen"`, "og-invite.jpg"},
		"/invite/odd":       {"&lt;script&gt;"},
	} {
		got := body(get(h, "GET", path))
		for _, s := range want {
			if !strings.Contains(got, s) {
				t.Errorf("%s: no %s in %s", path, s, got)
			}
		}
		if strings.Contains(got, "<script>x") {
			t.Errorf("%s: a name got into the page as code", path)
		}
	}
	r := httptest.NewRequest("GET", "/", nil)
	r.Header.Set("X-Forwarded-Proto", "https")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if !strings.Contains(body(w), "https://example.com/og.jpg") {
		t.Error("behind an https proxy the image address should be https")
	}
}

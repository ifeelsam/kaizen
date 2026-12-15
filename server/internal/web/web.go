// Package web serves the dashboard (built by apps/web, copied into dist/ by `pnpm --filter @fitness/web embed`).
package web

import (
	"embed"
	"io/fs"
	"net/http"
	"path"
	"strings"
)

//go:embed all:dist
var embedded embed.FS

const placeholder = `<!doctype html><meta charset="utf-8"><title>Kaizen</title><body style="font-family:system-ui;background:#000;color:#f5f5f7;padding:2rem"><h1>The dashboard is not built into this server</h1><p>Run <code>pnpm --filter @fitness/web embed</code> and rebuild the server. The API at /api works without it.</p>`

// Mount serves the dashboard for everything except /api/, which goes to api.
func Mount(api http.Handler) http.Handler {
	sub, err := fs.Sub(embedded, "dist")
	if err != nil {
		panic(err)
	}
	return mount(api, sub)
}

func mount(api http.Handler, files fs.FS) http.Handler {
	mux := http.NewServeMux()
	mux.Handle("/api/", api)
	mux.Handle("/", spa(files))
	return mux
}

// spa serves a file if there is one and the dashboard's index page for any other address (so /invite/<token> and
// reloads work). Hashed files under /assets/ never change, so they are cached for a year; the index never is.
func spa(files fs.FS) http.Handler {
	index, indexErr := fs.ReadFile(files, "index.html")
	static := http.FileServerFS(files)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		// The page handles passwords and invite tokens (which sit in the address): no outside scripts, no framing, and no
		// referrer, so a token is never sent on to another site.
		h.Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "no-referrer")

		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		name := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if name != "" && name != "index.html" {
			if f, err := files.Open(name); err == nil {
				info, statErr := f.Stat()
				f.Close()
				if statErr == nil && !info.IsDir() {
					if strings.HasPrefix(name, "assets/") {
						h.Set("Cache-Control", "public, max-age=31536000, immutable")
					}
					static.ServeHTTP(w, r)
					return
				}
			}
			if strings.Contains(path.Base(name), ".") && !strings.HasPrefix(name, "invite/") { // a missing file, not a page
				http.NotFound(w, r)
				return
			}
		}
		h.Set("Cache-Control", "no-cache")
		h.Set("Content-Type", "text/html; charset=utf-8")
		if indexErr != nil {
			w.Write([]byte(placeholder))
			return
		}
		w.Write(index)
	})
}

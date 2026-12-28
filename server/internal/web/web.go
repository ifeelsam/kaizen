// Package web serves the dashboard (built by apps/web, copied into dist/ by `pnpm --filter @fitness/web embed`).
package web

import (
	"bytes"
	"context"
	"embed"
	"html"
	"io/fs"
	"net/http"
	"path"
	"strings"
)

//go:embed all:dist
var embedded embed.FS

const placeholder = `<!doctype html><meta charset="utf-8"><title>Kaizen</title><body style="font-family:system-ui;background:#000;color:#f5f5f7;padding:2rem"><h1>The dashboard is not built into this server</h1><p>Run <code>pnpm --filter @fitness/web embed</code> and rebuild the server. The API at /api works without it.</p>`

// Inviter names who made an invite, or "" if the invite does not work.
type Inviter func(ctx context.Context, token string) string

// Mount serves the dashboard for everything except /api/, which goes to api.
func Mount(api http.Handler, inviter Inviter) http.Handler {
	sub, err := fs.Sub(embedded, "dist")
	if err != nil {
		panic(err)
	}
	return mount(api, sub, inviter)
}

func mount(api http.Handler, files fs.FS, inviter Inviter) http.Handler {
	mux := http.NewServeMux()
	mux.Handle("/api/", api)
	mux.Handle("/", spa(files, inviter))
	return mux
}

// spa serves a file if there is one and the dashboard's index page for any other address (so /invite/<token> and
// reloads work). Hashed files under /assets/ never change, so they are cached for a year; the index never is.
func spa(files fs.FS, inviter Inviter) http.Handler {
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
		w.Write(bytes.Replace(index, []byte("</head>"), []byte(preview(r, name, inviter)+"</head>"), 1))
	})
}

// preview is what chat apps show for a link. They do not run the page's code, so the tags have to be in the page as served.
// The images are made from design/og.html.
func preview(r *http.Request, name string, inviter Inviter) string {
	title, text, image, alt := "Kaizen", "Your workouts, food and progress in one place.", "og.jpg", "Kaizen: Train. Eat. Improve every week."
	if token, ok := strings.CutPrefix(name, "invite/"); ok {
		title, text, image, alt = "You’re invited to Kaizen", "Your spot is ready. Pick a name and a password to join.", "og-invite.jpg", "A ticket that says: You’re invited. Someone saved you a spot."
		if from := inviter(r.Context(), token); from != "" {
			title = from + " invited you to Kaizen"
		}
	}
	// The image needs a full address. The one this page was asked for on is the one that works for whoever is asking.
	scheme := "http"
	if r.TLS != nil || strings.HasPrefix(r.Header.Get("X-Forwarded-Proto"), "https") {
		scheme = "https"
	}
	var b strings.Builder
	for _, t := range [][2]string{
		{"og:type", "website"}, {"og:site_name", "Kaizen"}, {"og:title", title}, {"og:description", text},
		{"og:image", scheme + "://" + r.Host + "/" + image}, {"og:image:width", "1200"}, {"og:image:height", "630"}, {"og:image:alt", alt},
	} {
		b.WriteString(`<meta property="` + t[0] + `" content="` + html.EscapeString(t[1]) + "\">\n")
	}
	b.WriteString(`<meta name="twitter:card" content="summary_large_image">` + "\n" + `<meta name="description" content="` + html.EscapeString(text) + "\">\n")
	return b.String()
}

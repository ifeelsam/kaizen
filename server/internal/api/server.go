package api

import (
	"context"
	"database/sql"
	"net/http"
	"time"

	"github.com/ifeelsam/fitness/server/internal/barcode"
	"github.com/ifeelsam/fitness/server/internal/catalog"
	"github.com/ifeelsam/fitness/server/internal/store"
)

// SchemaVersion is the newest app schema this server understands (the app's SQLite migration number).
// The server accepts a range and tells an older app to update, instead of corrupting data.
const SchemaVersion = 8

type Server struct {
	Version   string
	PublicURL string
	DB        *sql.DB
	Now       func() time.Time // tests set this; nil means the real clock
	// BarcodeURL is where product barcodes are looked up. Empty means Open Food Facts; tests point it at a fake.
	BarcodeURL string

	q        *store.Queries
	cat      *catalog.Catalog
	barcodes *barcode.Lookup
	logins   *throttle
	handler  http.Handler
	initErr  error
	initDone bool
}

var _ StrictServerInterface = (*Server)(nil)

func (s *Server) now() time.Time {
	if s.Now != nil {
		return s.Now()
	}
	return time.Now()
}

func (s *Server) GetHealth(ctx context.Context, _ GetHealthRequestObject) (GetHealthResponseObject, error) {
	return GetHealth200JSONResponse{Status: Ok, Version: s.Version, SchemaVersion: SchemaVersion}, nil
}

// Handler is the whole HTTP surface of the server.
func (s *Server) Handler() http.Handler {
	if s.initDone {
		return s.handler
	}
	s.initDone = true
	s.q = store.New(s.DB)
	s.cat = catalog.Load()
	s.barcodes = &barcode.Lookup{DB: s.DB, BaseURL: s.BarcodeURL, Now: s.now}
	s.logins = newThrottle(10, 15*time.Minute)
	rules, err := accessRules()
	if err != nil {
		panic(err) // the embedded contract failing to load is a build error
	}
	strict := NewStrictHandlerWithOptions(s, []StrictMiddlewareFunc{s.authMiddleware(rules)}, StrictHTTPServerOptions{
		RequestErrorHandlerFunc:  requestErrorHandler,
		ResponseErrorHandlerFunc: responseErrorHandler,
	})
	s.handler = Handler(strict)
	return s.handler
}

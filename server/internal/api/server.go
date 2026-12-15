package api

import (
	"context"
	"net/http"
)

// SchemaVersion is the newest app schema this server understands (the app's SQLite migration number).
// The server accepts a range and tells an older app to update, instead of corrupting data.
const SchemaVersion = 7

type Server struct {
	Version string
}

var _ StrictServerInterface = (*Server)(nil)

func (s *Server) GetHealth(ctx context.Context, _ GetHealthRequestObject) (GetHealthResponseObject, error) {
	return GetHealth200JSONResponse{Status: Ok, Version: s.Version, SchemaVersion: SchemaVersion}, nil
}

// Handler is the whole HTTP surface of the server.
func (s *Server) Handler() http.Handler {
	return Handler(NewStrictHandler(s, nil))
}

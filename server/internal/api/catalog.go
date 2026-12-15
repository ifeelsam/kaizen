package api

import (
	"context"
	"net/http"
	"strings"
)

func (s *Server) GetCatalog(ctx context.Context, _ GetCatalogRequestObject) (GetCatalogResponseObject, error) {
	return GetCatalog200JSONResponse{Catalog: s.cat.Version, Exercises: len(s.cat.Exercises), Foods: len(s.cat.Foods), Templates: len(s.cat.Templates)}, nil
}

func (s *Server) ListCatalogExercises(ctx context.Context, _ ListCatalogExercisesRequestObject) (ListCatalogExercisesResponseObject, error) {
	return ListCatalogExercises200JSONResponse(s.cat.Exercises), nil
}

func (s *Server) GetCatalogTemplates(ctx context.Context, _ GetCatalogTemplatesRequestObject) (GetCatalogTemplatesResponseObject, error) {
	return GetCatalogTemplates200JSONResponse(s.cat.Templates), nil
}

func (s *Server) SearchCatalogFoods(ctx context.Context, req SearchCatalogFoodsRequestObject) (SearchCatalogFoodsResponseObject, error) {
	if strings.TrimSpace(req.Params.Q) == "" {
		return nil, errf(http.StatusBadRequest, "bad_request", "Type something to search for.")
	}
	limit := 20
	if req.Params.Limit != nil {
		limit = min(max(*req.Params.Limit, 1), 50)
	}
	return SearchCatalogFoods200JSONResponse(s.cat.SearchFoods(req.Params.Q, limit)), nil
}

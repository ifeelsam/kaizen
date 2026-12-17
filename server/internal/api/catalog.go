package api

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/ifeelsam/fitness/server/internal/barcode"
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

func (s *Server) GetCatalogBarcode(ctx context.Context, req GetCatalogBarcodeRequestObject) (GetCatalogBarcodeResponseObject, error) {
	p, err := s.barcodes.Get(ctx, req.Code)
	switch {
	case err == nil:
		return GetCatalogBarcode200JSONResponse{
			Code: p.Code, Name: p.Name, Brand: strPtr(p.Brand), Kcal100: p.Kcal100, Protein100: p.Protein100,
			Carbs100: p.Carbs100, Fat100: p.Fat100, ServingGrams: p.ServingGrams, ServingLabel: strPtr(p.ServingLabel),
		}, nil
	case errors.Is(err, barcode.ErrBadCode):
		return nil, errf(http.StatusBadRequest, "bad_request", "A barcode is 8 to 14 digits.")
	case errors.Is(err, barcode.ErrNotFound):
		return nil, errf(http.StatusNotFound, "not_found", "That product is not in the food database, or it lists no calories.")
	case errors.Is(err, barcode.ErrUpstream):
		return nil, errf(http.StatusBadGateway, "upstream", "The product database could not be reached. Try again, or search for the food by name.")
	}
	return nil, err
}

func strPtr(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

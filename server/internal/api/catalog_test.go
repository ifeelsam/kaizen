package api

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func TestCatalogNeedsSignIn(t *testing.T) {
	e := newEnv(t)
	e.setup()
	for _, p := range []string{"/api/catalog", "/api/catalog/exercises", "/api/catalog/templates", "/api/catalog/foods?q=roti"} {
		if st := e.call("GET", p, "", nil, nil); st != 401 {
			t.Errorf("%s signed out: %d", p, st)
		}
	}
}

func TestCatalogServesTheReferenceData(t *testing.T) {
	e := newEnv(t)
	tok := e.setup()
	var info CatalogInfo
	if st := e.call("GET", "/api/catalog", tok, nil, &info); st != 200 || info.Catalog == "" || info.Exercises < 800 || info.Foods < 200 || info.Templates < 1 {
		t.Fatalf("catalog: %d %+v", st, info)
	}
	var ex []map[string]any
	e.call("GET", "/api/catalog/exercises", tok, nil, &ex)
	if len(ex) != info.Exercises || ex[0]["id"] == nil || ex[0]["name"] == nil {
		t.Fatalf("exercises: %d rows, first %v", len(ex), ex[0])
	}
	var tpl map[string]any
	e.call("GET", "/api/catalog/templates", tok, nil, &tpl)
	if tpl["moves"] == nil {
		t.Fatalf("templates missing: %v", tpl)
	}
}

func TestCatalogFoodSearch(t *testing.T) {
	e := newEnv(t)
	tok := e.setup()
	var foods []map[string]any
	if st := e.call("GET", "/api/catalog/foods?q="+url.QueryEscape("roti"), tok, nil, &foods); st != 200 || len(foods) == 0 {
		t.Fatalf("search: %d %d results", st, len(foods))
	}
	if foods[0]["kcal100"] == nil || foods[0]["portions"] == nil {
		t.Fatalf("a food should carry its numbers and portions: %v", foods[0])
	}
	var few []map[string]any
	e.call("GET", "/api/catalog/foods?q=a&limit=2", tok, nil, &few)
	if len(few) != 2 {
		t.Fatalf("limit: %d", len(few))
	}
	var capped []map[string]any
	e.call("GET", "/api/catalog/foods?q=a&limit=9999", tok, nil, &capped)
	if len(capped) > 50 {
		t.Fatalf("limit not capped: %d", len(capped))
	}
	if st, code := e.code("GET", "/api/catalog/foods?q=%20%20", tok, nil); st != 400 || code != "bad_request" {
		t.Fatalf("blank query: %d %s", st, code)
	}
	if st := e.call("GET", "/api/catalog/foods", tok, nil, nil); st != 400 {
		t.Fatalf("missing q: %d", st)
	}
}

func TestCatalogBarcode(t *testing.T) {
	var asked []string
	off := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		asked = append(asked, r.URL.Path)
		switch {
		case strings.Contains(r.URL.Path, "5000168001001"):
			w.Write([]byte(`{"status":1,"product":{"product_name":"Digestive biscuits","brands":"McVitie's","nutriments":{"energy-kcal_100g":471.4,"proteins_100g":6.8,"carbohydrates_100g":62,"fat_100g":20},"serving_quantity":15,"serving_size":"1 biscuit (15 g)"}}`))
		case strings.Contains(r.URL.Path, "12345670"):
			w.WriteHeader(404)
			w.Write([]byte(`{"status":0}`))
		default:
			w.WriteHeader(503)
		}
	}))
	defer off.Close()

	e := newEnv(t, func(s *Server) { s.BarcodeURL = off.URL })
	tok := e.setup()
	if st := e.call("GET", "/api/catalog/barcodes/5000168001001", "", nil, nil); st != 401 {
		t.Fatalf("signed out: %d", st)
	}
	var p BarcodeProduct
	if st := e.call("GET", "/api/catalog/barcodes/5000168001001", tok, nil, &p); st != 200 {
		t.Fatalf("found: %d", st)
	}
	if p.Name != "Digestive biscuits" || p.Kcal100 != 471.4 || p.Protein100 != 6.8 || p.ServingGrams == nil || *p.ServingGrams != 15 || p.Brand == nil || *p.Brand != "McVitie's" {
		t.Fatalf("product: %+v", p)
	}
	e.call("GET", "/api/catalog/barcodes/5000168001001", tok, nil, &p)
	if len(asked) != 1 {
		t.Fatalf("the second lookup should come from the saved answer: %v", asked)
	}
	if st, code := e.code("GET", "/api/catalog/barcodes/12345670", tok, nil); st != 404 || code != "not_found" {
		t.Fatalf("missing: %d %s", st, code)
	}
	if st, code := e.code("GET", "/api/catalog/barcodes/87654321", tok, nil); st != 502 || code != "upstream" {
		t.Fatalf("upstream down: %d %s", st, code)
	}
	if st, code := e.code("GET", "/api/catalog/barcodes/notabarcode", tok, nil); st != 400 || code != "bad_request" {
		t.Fatalf("bad code: %d %s", st, code)
	}
	if len(asked) != 3 {
		t.Fatalf("a bad code must not reach Open Food Facts: %v", asked)
	}
}

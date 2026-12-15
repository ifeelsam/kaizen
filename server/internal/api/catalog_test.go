package api

import (
	"net/url"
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

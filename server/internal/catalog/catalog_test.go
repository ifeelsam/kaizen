package catalog

import (
	"os"
	"strings"
	"testing"
)

// The embedded copies must match the repo's /data folder, or an updated catalog would silently not ship.
func TestEmbeddedDataMatchesTheDataFolder(t *testing.T) {
	for _, f := range []string{"exercises", "foods", "templates", "version"} {
		want, err := os.ReadFile("../../../data/" + f + ".json")
		if err != nil {
			t.Fatal(err)
		}
		got, err := files.ReadFile("data/" + f + ".json")
		if err != nil {
			t.Fatal(err)
		}
		if string(want) != string(got) {
			t.Fatalf("%s.json is stale: run server/gen.sh", f)
		}
	}
}

func TestLoad(t *testing.T) {
	c := Load()
	if c.Version == "" || len(c.Exercises) < 800 || len(c.Foods) < 200 || len(c.Templates) == 0 {
		t.Fatalf("unexpected sizes: version=%q exercises=%d foods=%d templates=%d", c.Version, len(c.Exercises), len(c.Foods), len(c.Templates))
	}
}

func names(foods []map[string]any) []string {
	var out []string
	for _, f := range foods {
		out = append(out, f["name"].(string))
	}
	return out
}

func TestSearchFoods(t *testing.T) {
	c := Load()
	got := names(c.SearchFoods("roti", 50))
	if len(got) < 3 {
		t.Fatalf("expected several rotis, got %v", got)
	}
	for _, n := range got {
		if !strings.Contains(strings.ToLower(n), "roti") {
			t.Errorf("%q does not contain the query", n)
		}
	}
	if !strings.HasPrefix(strings.ToLower(got[0]), "roti") {
		t.Errorf("a name starting with the query should come first, got %q", got[0])
	}

	t.Run("every word has to match, in any order", func(t *testing.T) {
		for _, n := range names(c.SearchFoods("ghee roti", 50)) {
			l := strings.ToLower(n)
			if !strings.Contains(l, "ghee") || !strings.Contains(l, "roti") {
				t.Errorf("%q should not match", n)
			}
		}
		if len(c.SearchFoods("ghee roti", 50)) == 0 {
			t.Error("'Roti with ghee' should match 'ghee roti'")
		}
	})
	t.Run("case does not matter", func(t *testing.T) {
		if len(c.SearchFoods("ROTI", 50)) != len(c.SearchFoods("roti", 50)) {
			t.Error("case changed the result")
		}
	})
	t.Run("the limit is respected and empty queries find nothing", func(t *testing.T) {
		if len(c.SearchFoods("a", 3)) != 3 {
			t.Error("limit ignored")
		}
		if len(c.SearchFoods("   ", 10)) != 0 || len(c.SearchFoods("", 10)) != 0 {
			t.Error("a blank query should return nothing")
		}
		if len(c.SearchFoods("zzzzqqq", 10)) != 0 {
			t.Error("nonsense should return nothing")
		}
	})
}

package barcode

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	_ "modernc.org/sqlite"
)

type fake struct {
	srv   *httptest.Server
	hits  atomic.Int32
	reply func(code string) (int, string)
}

func newFake(t *testing.T, reply func(code string) (int, string)) *fake {
	t.Helper()
	f := &fake{reply: reply}
	f.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.hits.Add(1)
		if !strings.Contains(r.UserAgent(), "Kaizen") {
			t.Errorf("User-Agent should say who is asking: %q", r.UserAgent())
		}
		if strings.Contains(r.Header.Get("Authorization")+r.URL.RawQuery, "token") {
			t.Errorf("nothing about the user should be sent")
		}
		code := strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/api/v2/product/"), ".json")
		st, body := f.reply(code)
		w.WriteHeader(st)
		_, _ = w.Write([]byte(body))
	}))
	t.Cleanup(f.srv.Close)
	return f
}

func newLookup(t *testing.T, f *fake, now *time.Time) *Lookup {
	t.Helper()
	db, err := sql.Open("sqlite", ":memory:")
	if err != nil {
		t.Fatal(err)
	}
	db.SetMaxOpenConns(1)
	t.Cleanup(func() { db.Close() })
	if _, err := db.Exec(`CREATE TABLE barcodes (code TEXT PRIMARY KEY, status TEXT NOT NULL, data TEXT NOT NULL, fetched_at INTEGER NOT NULL)`); err != nil {
		t.Fatal(err)
	}
	return &Lookup{DB: db, BaseURL: f.srv.URL, Now: func() time.Time { return *now }}
}

const biscuit = `{"status":1,"product":{"product_name":"  Digestive biscuits ","brands":"McVitie's, Other","nutriments":{"energy-kcal_100g":471.4,"proteins_100g":6.84,"carbohydrates_100g":62.0,"fat_100g":20.04},"serving_quantity":"15","serving_size":"1 biscuit (15 g)"}}`

func TestFoundProduct(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	f := newFake(t, func(string) (int, string) { return 200, biscuit })
	p, err := newLookup(t, f, &now).Get(context.Background(), "5000168001001")
	if err != nil {
		t.Fatal(err)
	}
	if p.Code != "5000168001001" || p.Name != "Digestive biscuits" || p.Brand != "McVitie's" {
		t.Errorf("names: %+v", p)
	}
	if p.Kcal100 != 471.4 || p.Protein100 != 6.8 || p.Carbs100 != 62 || p.Fat100 != 20 {
		t.Errorf("numbers (to one decimal): %+v", p)
	}
	if p.ServingGrams == nil || *p.ServingGrams != 15 || p.ServingLabel != "1 biscuit (15 g)" {
		t.Errorf("serving: %+v", p)
	}
}

func TestEnergyInKilojoulesWhenThereAreNoKcal(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	f := newFake(t, func(string) (int, string) {
		return 200, `{"status":1,"product":{"product_name":"Juice","nutriments":{"energy_100g":184,"proteins_100g":0.5,"carbohydrates_100g":10,"fat_100g":0}}}`
	})
	p, err := newLookup(t, f, &now).Get(context.Background(), "12345670")
	if err != nil || p.Kcal100 != 44 { // 184 kJ / 4.184
		t.Fatalf("%+v %v", p, err)
	}
}

func TestMissingNutrientsCountAsZeroButCaloriesAreRequired(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	f := newFake(t, func(c string) (int, string) {
		if c == "12345670" {
			return 200, `{"status":1,"product":{"product_name":"Water","nutriments":{"energy-kcal_100g":0}}}`
		}
		return 200, `{"status":1,"product":{"product_name":"Mystery","nutriments":{"proteins_100g":3}}}`
	})
	l := newLookup(t, f, &now)
	if p, err := l.Get(context.Background(), "12345670"); err != nil || p.Kcal100 != 0 || p.Protein100 != 0 {
		t.Errorf("zero calories is a real answer: %+v %v", p, err)
	}
	if _, err := l.Get(context.Background(), "12345687"); !errors.Is(err, ErrNotFound) {
		t.Errorf("no calories at all: want ErrNotFound, got %v", err)
	}
}

func TestNotInTheDatabase(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	for name, reply := range map[string]func(string) (int, string){
		"status 0": func(string) (int, string) { return 200, `{"status":0,"status_verbose":"product not found"}` },
		"http 404": func(string) (int, string) { return 404, `{"status":0}` },
		"no name": func(string) (int, string) {
			return 200, `{"status":1,"product":{"nutriments":{"energy-kcal_100g":100}}}`
		},
	} {
		f := newFake(t, reply)
		p, err := newLookup(t, f, &now).Get(context.Background(), "12345670")
		if name == "no name" {
			if err != nil || p.Name != "Unnamed product" {
				t.Errorf("%s: %+v %v", name, p, err)
			}
			continue
		}
		if !errors.Is(err, ErrNotFound) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestCodesAreChecked(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	f := newFake(t, func(string) (int, string) { return 200, biscuit })
	l := newLookup(t, f, &now)
	for _, bad := range []string{"", "1234567", "123456789012345", "12345abc", "1234 5678", "../etc/passwd", "5000168001001\n"} {
		if _, err := l.Get(context.Background(), bad); !errors.Is(err, ErrBadCode) {
			t.Errorf("%q: %v", bad, err)
		}
	}
	for _, ok := range []string{"12345670", "123456789012", "5000168001001", "12345678901234"} {
		if !ValidCode(ok) {
			t.Errorf("%q should be fine", ok)
		}
	}
	if f.hits.Load() != 0 {
		t.Errorf("a bad code must never reach Open Food Facts (%d calls)", f.hits.Load())
	}
}

func TestAnAnswerIsAskedForOnce(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	f := newFake(t, func(string) (int, string) { return 200, biscuit })
	l := newLookup(t, f, &now)
	a, _ := l.Get(context.Background(), "5000168001001")
	b, err := l.Get(context.Background(), "5000168001001")
	if err != nil || a.Name != b.Name || f.hits.Load() != 1 {
		t.Fatalf("hits %d, %v", f.hits.Load(), err)
	}
	now = now.Add(FoundTTL - time.Second)
	_, _ = l.Get(context.Background(), "5000168001001")
	if f.hits.Load() != 1 {
		t.Errorf("still fresh just before the limit: %d", f.hits.Load())
	}
	now = now.Add(2 * time.Second)
	_, _ = l.Get(context.Background(), "5000168001001")
	if f.hits.Load() != 2 {
		t.Errorf("asks again after %v: %d", FoundTTL, f.hits.Load())
	}
}

func TestAMissIsRememberedForLessTime(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	f := newFake(t, func(string) (int, string) { return 200, `{"status":0}` })
	l := newLookup(t, f, &now)
	for i := 0; i < 3; i++ {
		if _, err := l.Get(context.Background(), "12345670"); !errors.Is(err, ErrNotFound) {
			t.Fatal(err)
		}
	}
	if f.hits.Load() != 1 {
		t.Errorf("a miss should be cached: %d", f.hits.Load())
	}
	now = now.Add(MissingTTL + time.Second) // someone may have added it since
	_, _ = l.Get(context.Background(), "12345670")
	if f.hits.Load() != 2 {
		t.Errorf("a miss expires sooner: %d", f.hits.Load())
	}
	if MissingTTL >= FoundTTL {
		t.Errorf("misses must expire before hits")
	}
}

func TestWhenOpenFoodFactsIsDown(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	up := true
	f := newFake(t, func(string) (int, string) {
		if up {
			return 200, biscuit
		}
		return 503, "down"
	})
	l := newLookup(t, f, &now)
	// Nothing cached: an honest error, which is not "not found".
	up = false
	if _, err := l.Get(context.Background(), "5000168001001"); !errors.Is(err, ErrUpstream) || errors.Is(err, ErrNotFound) {
		t.Fatalf("down, nothing cached: %v", err)
	}
	// Once cached, an old answer beats no answer.
	up = true
	if _, err := l.Get(context.Background(), "5000168001001"); err != nil {
		t.Fatal(err)
	}
	now = now.Add(FoundTTL + time.Hour)
	up = false
	p, err := l.Get(context.Background(), "5000168001001")
	if err != nil || p.Name != "Digestive biscuits" {
		t.Fatalf("down, stale copy: %+v %v", p, err)
	}
	// A failed refresh is not remembered as a miss.
	up = true
	if p, err := l.Get(context.Background(), "5000168001001"); err != nil || p == nil {
		t.Fatalf("back up: %v", err)
	}
}

func TestAnUnreadableAnswerIsAnUpstreamError(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	f := newFake(t, func(string) (int, string) { return 200, "<html>captive portal</html>" })
	if _, err := newLookup(t, f, &now).Get(context.Background(), "12345670"); !errors.Is(err, ErrUpstream) {
		t.Fatalf("%v", err)
	}
}

func TestAServingThatIsNotARealWeightIsLeftOut(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	for _, q := range []string{`"abc"`, `"0"`, `0`, `-5`, `null`} {
		f := newFake(t, func(string) (int, string) {
			return 200, `{"status":1,"product":{"product_name":"Crisps","nutriments":{"energy-kcal_100g":520},"serving_quantity":` + q + `,"serving_size":"a handful"}}`
		})
		p, err := newLookup(t, f, &now).Get(context.Background(), "12345670")
		if err != nil || p.ServingGrams != nil || p.ServingLabel != "" {
			t.Errorf("%s: %+v %v", q, p, err)
		}
	}
}

func TestAHungServerDoesNotHangUs(t *testing.T) {
	now := time.Unix(1_800_000_000, 0)
	f := newFake(t, func(string) (int, string) { return 200, biscuit })
	l := newLookup(t, f, &now)
	ctx, cancel := context.WithTimeout(context.Background(), time.Nanosecond)
	defer cancel()
	time.Sleep(time.Millisecond)
	if _, err := l.Get(ctx, "5000168001001"); !errors.Is(err, ErrUpstream) {
		t.Fatalf("cancelled: %v", err)
	}
}

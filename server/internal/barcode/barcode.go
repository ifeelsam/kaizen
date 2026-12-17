// Package barcode looks up packaged foods by barcode in Open Food Facts, from the server, and remembers the answers.
// The phone never talks to a third party, and a product is asked about once. Nothing about the person is sent.
package barcode

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"
)

const (
	// DefaultBaseURL is the public Open Food Facts API.
	DefaultBaseURL = "https://world.openfoodfacts.org"
	// FoundTTL is how long a product is trusted before it is asked about again. MissingTTL is shorter: someone may add it.
	FoundTTL   = 30 * 24 * time.Hour
	MissingTTL = 24 * time.Hour

	userAgent = "Kaizen-selfhosted/1.0 (open source fitness tracker)"
	maxBody   = 1 << 20
)

var (
	ErrBadCode  = errors.New("barcode: not a barcode")
	ErrNotFound = errors.New("barcode: product not found, or it has no calories listed")
	ErrUpstream = errors.New("barcode: Open Food Facts did not answer")
)

// Product is a packaged food in the shape the app's foods use, per 100 g.
type Product struct {
	Code         string   `json:"code"`
	Name         string   `json:"name"`
	Brand        string   `json:"brand,omitempty"`
	Kcal100      float64  `json:"kcal100"`
	Protein100   float64  `json:"protein100"`
	Carbs100     float64  `json:"carbs100"`
	Fat100       float64  `json:"fat100"`
	ServingGrams *float64 `json:"servingGrams,omitempty"`
	ServingLabel string   `json:"servingLabel,omitempty"`
}

type Lookup struct {
	DB      *sql.DB
	Client  *http.Client // nil means one with a short timeout
	BaseURL string       // empty means DefaultBaseURL; tests point it at a fake
	Now     func() time.Time
}

func (l *Lookup) now() time.Time {
	if l.Now != nil {
		return l.Now()
	}
	return time.Now()
}

// ValidCode accepts 8 to 14 digits: EAN-8, UPC-A, EAN-13 and ITF-14.
func ValidCode(code string) bool {
	if len(code) < 8 || len(code) > 14 {
		return false
	}
	for _, c := range code {
		if c < '0' || c > '9' {
			return false
		}
	}
	return true
}

// Get returns the product for a barcode: from the saved answer if it is fresh, else from Open Food Facts. If Open Food
// Facts cannot be reached, an old saved product is better than none; with nothing saved the error is ErrUpstream.
func (l *Lookup) Get(ctx context.Context, code string) (*Product, error) {
	if !ValidCode(code) {
		return nil, ErrBadCode
	}
	var status, data string
	var fetched int64
	err := l.DB.QueryRowContext(ctx, `SELECT status, data, fetched_at FROM barcodes WHERE code = ?`, code).Scan(&status, &data, &fetched)
	have := err == nil
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		if ctx.Err() != nil {
			return nil, fmt.Errorf("%w: %v", ErrUpstream, ctx.Err()) // the caller gave up or ran out of time
		}
		return nil, err
	}
	age := l.now().Sub(time.Unix(fetched, 0))
	if have && status == "found" && age < FoundTTL {
		return decode(data)
	}
	if have && status == "missing" && age < MissingTTL {
		return nil, ErrNotFound
	}

	p, ferr := l.fetch(ctx, code)
	switch {
	case ferr == nil:
		b, _ := json.Marshal(p)
		return p, l.save(ctx, code, "found", string(b))
	case errors.Is(ferr, ErrNotFound):
		return nil, errors.Join(ErrNotFound, l.save(ctx, code, "missing", "{}"))
	case have && status == "found":
		return decode(data) // stale, but better than nothing
	default:
		return nil, ferr
	}
}

func decode(data string) (*Product, error) {
	var p Product
	if err := json.Unmarshal([]byte(data), &p); err != nil {
		return nil, err
	}
	return &p, nil
}

func (l *Lookup) save(ctx context.Context, code, status, data string) error {
	_, err := l.DB.ExecContext(ctx,
		`INSERT INTO barcodes (code, status, data, fetched_at) VALUES (?, ?, ?, ?)
		 ON CONFLICT (code) DO UPDATE SET status = excluded.status, data = excluded.data, fetched_at = excluded.fetched_at`,
		code, status, data, l.now().Unix())
	return err
}

func (l *Lookup) fetch(ctx context.Context, code string) (*Product, error) {
	base := l.BaseURL
	if base == "" {
		base = DefaultBaseURL
	}
	client := l.Client
	if client == nil {
		client = &http.Client{Timeout: 8 * time.Second}
	}
	url := fmt.Sprintf("%s/api/v2/product/%s.json?fields=product_name,generic_name,brands,nutriments,serving_quantity,serving_size", base, code)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", userAgent)
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil, ErrNotFound
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%w: status %d", ErrUpstream, resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBody))
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrUpstream, err)
	}
	var r struct {
		Status  int `json:"status"`
		Product struct {
			Name      string         `json:"product_name"`
			Generic   string         `json:"generic_name"`
			Brands    string         `json:"brands"`
			Nutrients map[string]any `json:"nutriments"`
			Quantity  any            `json:"serving_quantity"`
			Serving   string         `json:"serving_size"`
		} `json:"product"`
	}
	if err := json.Unmarshal(body, &r); err != nil {
		return nil, fmt.Errorf("%w: unreadable answer", ErrUpstream)
	}
	if r.Status != 1 {
		return nil, ErrNotFound
	}
	n := r.Product.Nutrients
	kcal, ok := number(n["energy-kcal_100g"])
	if !ok {
		kj, hasKJ := number(n["energy_100g"])
		if !hasKJ {
			return nil, ErrNotFound
		}
		kcal = kj / 4.184
	}
	p := &Product{
		Code:       code,
		Name:       firstNonEmpty(r.Product.Name, r.Product.Generic, "Unnamed product"),
		Brand:      strings.TrimSpace(strings.Split(r.Product.Brands, ",")[0]),
		Kcal100:    round1(kcal),
		Protein100: round1(nutrient(n, "proteins_100g")),
		Carbs100:   round1(nutrient(n, "carbohydrates_100g")),
		Fat100:     round1(nutrient(n, "fat_100g")),
	}
	if g, ok := number(r.Product.Quantity); ok && g > 0 {
		p.ServingGrams = &g
		p.ServingLabel = strings.TrimSpace(r.Product.Serving)
	}
	return p, nil
}

func firstNonEmpty(vs ...string) string {
	for _, v := range vs {
		if v = strings.TrimSpace(v); v != "" {
			return v
		}
	}
	return ""
}

func nutrient(n map[string]any, key string) float64 {
	v, _ := number(n[key])
	return v
}

// number reads a JSON number, or a number written as text, which Open Food Facts uses for some fields.
func number(v any) (float64, bool) {
	switch x := v.(type) {
	case float64:
		return x, !math.IsNaN(x) && !math.IsInf(x, 0)
	case string:
		f, err := strconv.ParseFloat(strings.TrimSpace(x), 64)
		return f, err == nil && !math.IsNaN(f) && !math.IsInf(f, 0)
	}
	return 0, false
}

func round1(f float64) float64 { return math.Round(f*10) / 10 }

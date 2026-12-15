package config

import "testing"

func TestDefaults(t *testing.T) {
	c := fromLookup(func(string) string { return "" })
	if c.Addr != ":8080" || c.DataDir != "/data" || c.DBPath != "/data/fitness.db" {
		t.Fatalf("unexpected defaults: %+v", c)
	}
}

func TestOverrides(t *testing.T) {
	env := map[string]string{"ADDR": ":9000", "DATA_DIR": "/srv/fit", "PUBLIC_URL": "https://fit.example.com"}
	c := fromLookup(func(k string) string { return env[k] })
	if c.Addr != ":9000" || c.DBPath != "/srv/fit/fitness.db" || c.PublicURL != "https://fit.example.com" {
		t.Fatalf("unexpected: %+v", c)
	}
	env["DB_PATH"] = "/elsewhere.db"
	if c = fromLookup(func(k string) string { return env[k] }); c.DBPath != "/elsewhere.db" {
		t.Fatalf("DB_PATH ignored: %+v", c)
	}
}

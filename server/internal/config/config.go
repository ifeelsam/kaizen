// Package config reads the server's settings from environment variables. No secrets live in code or in the repo.
package config

import (
	"os"
	"path/filepath"
)

type Config struct {
	Addr      string // listen address, default :8080
	DataDir   string // everything the server writes lives here: database, backups, photos
	DBPath    string // default <DataDir>/fitness.db
	PublicURL string // the address phones use, shown in invite links
}

func FromEnv() Config { return fromLookup(os.Getenv) }

func fromLookup(get func(string) string) Config {
	or := func(key, def string) string {
		if v := get(key); v != "" {
			return v
		}
		return def
	}
	c := Config{
		Addr:      or("ADDR", ":8080"),
		DataDir:   or("DATA_DIR", "/data"),
		PublicURL: get("PUBLIC_URL"),
	}
	c.DBPath = or("DB_PATH", filepath.Join(c.DataDir, "fitness.db"))
	return c
}

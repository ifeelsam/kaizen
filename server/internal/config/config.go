// Package config reads the server's settings from environment variables. No secrets live in code or in the repo.
package config

import (
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
)

type Config struct {
	Addr       string // listen address, default :8420
	DataDir    string // everything the server writes lives here: database, backups, photos
	DBPath     string // default <DataDir>/fitness.db
	PublicURL  string // the address phones use, shown in invite links
	BackupDir  string // default <DataDir>/backups
	BackupHour int    // hour of day (0-23, server time) for the nightly backup; -1 = no nightly backup
	BackupKeep int    // how many backups to keep
}

func FromEnv() (Config, error) { return fromLookup(os.Getenv) }

func fromLookup(get func(string) string) (Config, error) {
	or := func(key, def string) string {
		if v := get(key); v != "" {
			return v
		}
		return def
	}
	c := Config{
		Addr:      or("ADDR", ":8420"),
		DataDir:   or("DATA_DIR", "/data"),
		PublicURL: get("PUBLIC_URL"),
	}
	c.DBPath = or("DB_PATH", filepath.Join(c.DataDir, "fitness.db"))
	c.BackupDir = or("BACKUP_DIR", filepath.Join(c.DataDir, "backups"))

	c.BackupHour = 3
	if v := get("BACKUP_HOUR"); v != "" {
		if strings.EqualFold(v, "off") {
			c.BackupHour = -1
		} else if h, err := strconv.Atoi(v); err != nil || h < 0 || h > 23 {
			return c, fmt.Errorf("BACKUP_HOUR must be a number from 0 to 23, or \"off\" (got %q)", v)
		} else {
			c.BackupHour = h
		}
	}
	c.BackupKeep = 14
	if v := get("BACKUP_KEEP"); v != "" {
		if n, err := strconv.Atoi(v); err != nil || n < 1 {
			return c, fmt.Errorf("BACKUP_KEEP must be a whole number of 1 or more (got %q)", v)
		} else {
			c.BackupKeep = n
		}
	}
	return c, nil
}

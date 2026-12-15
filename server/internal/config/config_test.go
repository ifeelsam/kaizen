package config

import "testing"

func load(t *testing.T, env map[string]string) Config {
	t.Helper()
	c, err := fromLookup(func(k string) string { return env[k] })
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func TestDefaults(t *testing.T) {
	c := load(t, nil)
	if c.Addr != ":8080" || c.DataDir != "/data" || c.DBPath != "/data/fitness.db" || c.BackupDir != "/data/backups" || c.BackupHour != 3 || c.BackupKeep != 14 {
		t.Fatalf("unexpected defaults: %+v", c)
	}
}

func TestOverrides(t *testing.T) {
	c := load(t, map[string]string{"ADDR": ":9000", "DATA_DIR": "/srv/fit", "PUBLIC_URL": "https://fit.example.com", "BACKUP_HOUR": "22", "BACKUP_KEEP": "30"})
	if c.Addr != ":9000" || c.DBPath != "/srv/fit/fitness.db" || c.BackupDir != "/srv/fit/backups" || c.PublicURL != "https://fit.example.com" || c.BackupHour != 22 || c.BackupKeep != 30 {
		t.Fatalf("unexpected: %+v", c)
	}
	if c := load(t, map[string]string{"DB_PATH": "/elsewhere.db", "BACKUP_DIR": "/mnt/nas"}); c.DBPath != "/elsewhere.db" || c.BackupDir != "/mnt/nas" {
		t.Fatalf("DB_PATH / BACKUP_DIR ignored: %+v", c)
	}
}

func TestBackupCanBeSwitchedOffAndBadValuesAreRefused(t *testing.T) {
	if c := load(t, map[string]string{"BACKUP_HOUR": "off"}); c.BackupHour != -1 {
		t.Fatalf("off: %+v", c)
	}
	if c := load(t, map[string]string{"BACKUP_HOUR": "0"}); c.BackupHour != 0 {
		t.Fatalf("midnight must be allowed: %+v", c)
	}
	for _, env := range []map[string]string{{"BACKUP_HOUR": "24"}, {"BACKUP_HOUR": "-1"}, {"BACKUP_HOUR": "three"}, {"BACKUP_KEEP": "0"}, {"BACKUP_KEEP": "many"}} {
		if _, err := fromLookup(func(k string) string { return env[k] }); err == nil {
			t.Errorf("%v should be refused", env)
		}
	}
}

package backup

import (
	"database/sql"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/ifeelsam/fitness/server/internal/db"
	"github.com/ifeelsam/fitness/server/migrations"
)

func tmpDB(t *testing.T) (*sql.DB, string) {
	t.Helper()
	path := filepath.Join(t.TempDir(), "fitness.db")
	d, err := db.Open(path, migrations.FS)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { d.Close() })
	return d, path
}

func countMeta(t *testing.T, path string) int {
	t.Helper()
	d, err := sql.Open("sqlite", "file:"+path+"?mode=ro")
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	var n int
	if err := d.QueryRow(`SELECT COUNT(*) FROM meta`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func TestRunMakesAConsistentCopyWhileTheDatabaseIsInUse(t *testing.T) {
	d, _ := tmpDB(t)
	d.Exec(`INSERT INTO meta (key, value) VALUES ('a', '1'), ('b', '2')`)
	dir := filepath.Join(t.TempDir(), "backups") // does not exist yet
	at := time.Date(2026, 12, 15, 3, 0, 5, 0, time.UTC)
	file, err := Run(d, dir, at)
	if err != nil {
		t.Fatal(err)
	}
	if filepath.Base(file) != "fitness-20261215-030005.db" {
		t.Fatalf("name: %s", file)
	}
	if got := countMeta(t, file); got != 2 {
		t.Fatalf("backup holds %d rows, want 2", got)
	}
	// Later changes do not reach an earlier backup.
	d.Exec(`INSERT INTO meta (key, value) VALUES ('c', '3')`)
	if got := countMeta(t, file); got != 2 {
		t.Fatalf("backup changed afterwards: %d", got)
	}
	if entries, _ := os.ReadDir(dir); len(entries) != 1 {
		t.Fatalf("expected only the finished file in the folder (no temp files), got %d", len(entries))
	}
}

func TestRunTwiceInTheSameSecondDoesNotOverwrite(t *testing.T) {
	d, _ := tmpDB(t)
	dir := t.TempDir()
	at := time.Date(2026, 12, 15, 3, 0, 5, 0, time.UTC)
	a, err := Run(d, dir, at)
	if err != nil {
		t.Fatal(err)
	}
	b, err := Run(d, dir, at)
	if err != nil {
		t.Fatal(err)
	}
	if a == b {
		t.Fatal("second backup replaced the first")
	}
}

func TestPruneKeepsTheNewestAndLeavesOtherFilesAlone(t *testing.T) {
	dir := t.TempDir()
	for _, n := range []string{"fitness-20261201-030000.db", "fitness-20261202-030000.db", "fitness-20261203-030000.db", "fitness-20261204-030000.db", "notes.txt", "fitness-old.db"} {
		os.WriteFile(filepath.Join(dir, n), []byte("x"), 0o600)
	}
	removed, err := Prune(dir, 2)
	if err != nil {
		t.Fatal(err)
	}
	if len(removed) != 2 {
		t.Fatalf("removed %v", removed)
	}
	for _, keep := range []string{"fitness-20261203-030000.db", "fitness-20261204-030000.db", "notes.txt", "fitness-old.db"} {
		if _, err := os.Stat(filepath.Join(dir, keep)); err != nil {
			t.Errorf("%s should still be there", keep)
		}
	}
	if _, err := Prune(filepath.Join(dir, "missing"), 2); err != nil {
		t.Errorf("a missing folder is not an error: %v", err)
	}
	if removed, _ := Prune(dir, 0); len(removed) != 0 {
		t.Error("keep=0 must not delete everything")
	}
}

func TestNextRun(t *testing.T) {
	loc := time.FixedZone("x", 5*3600+1800)
	cases := []struct {
		now  time.Time
		hour int
		want time.Time
	}{
		{time.Date(2026, 12, 15, 1, 0, 0, 0, loc), 3, time.Date(2026, 12, 15, 3, 0, 0, 0, loc)},
		{time.Date(2026, 12, 15, 3, 0, 0, 0, loc), 3, time.Date(2026, 12, 16, 3, 0, 0, 0, loc)}, // exactly on the hour: tomorrow
		{time.Date(2026, 12, 15, 23, 59, 0, 0, loc), 3, time.Date(2026, 12, 16, 3, 0, 0, 0, loc)},
		{time.Date(2026, 12, 31, 23, 59, 0, 0, loc), 0, time.Date(2027, 1, 1, 0, 0, 0, 0, loc)},
	}
	for _, c := range cases {
		if got := NextRun(c.now, c.hour); !got.Equal(c.want) {
			t.Errorf("NextRun(%v, %d) = %v, want %v", c.now, c.hour, got, c.want)
		}
	}
}

func TestRestoreReplacesTheDatabaseAndKeepsTheOldOneAside(t *testing.T) {
	d, path := tmpDB(t)
	d.Exec(`INSERT INTO meta (key, value) VALUES ('keep', 'me')`)
	file, err := Run(d, t.TempDir(), time.Now())
	if err != nil {
		t.Fatal(err)
	}
	d.Exec(`INSERT INTO meta (key, value) VALUES ('after', 'backup')`)
	d.Close() // the server is stopped while restoring
	// A crash can leave journal files behind; they belong to the old database and must not be replayed into the restored one.
	os.WriteFile(path+"-wal", []byte("stale wal"), 0o600)
	os.WriteFile(path+"-shm", []byte("stale shm"), 0o600)

	aside, err := Restore(file, path, time.Date(2026, 12, 15, 9, 0, 0, 0, time.UTC))
	if err != nil {
		t.Fatal(err)
	}
	if got := countMeta(t, path); got != 1 {
		t.Fatalf("restored database has %d rows, want 1 (the backup's)", got)
	}
	if got := countMeta(t, aside); got != 2 {
		t.Fatalf("the database that was replaced should be kept aside with its 2 rows, has %d", got)
	}
	for _, ext := range []string{"-wal", "-shm"} {
		if _, err := os.Stat(path + ext); err == nil {
			t.Errorf("a leftover %s file from the old database would corrupt the restored one", ext)
		}
		if _, err := os.Stat(aside + ext); err != nil {
			t.Errorf("the old %s file should be kept with the old database", ext)
		}
	}
}

func TestRestoreRefusesThingsThatAreNotBackups(t *testing.T) {
	_, path := tmpDB(t)
	dir := t.TempDir()
	junk := filepath.Join(dir, "junk.db")
	os.WriteFile(junk, []byte("this is not sqlite"), 0o600)
	if _, err := Restore(junk, path, time.Now()); err == nil {
		t.Error("a text file was accepted")
	}
	empty := filepath.Join(dir, "empty.db")
	e, _ := sql.Open("sqlite", empty)
	e.Exec(`CREATE TABLE unrelated (x)`)
	e.Close()
	if _, err := Restore(empty, path, time.Now()); err == nil {
		t.Error("a database from some other program was accepted")
	}
	if _, err := Restore(filepath.Join(dir, "nope.db"), path, time.Now()); err == nil {
		t.Error("a missing file was accepted")
	}
	if got := countMeta(t, path); got != 0 {
		t.Errorf("the live database was touched by a refused restore")
	}
}

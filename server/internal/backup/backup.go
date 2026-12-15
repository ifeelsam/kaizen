// Package backup makes consistent copies of the server's SQLite database and restores them.
package backup

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"log"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"time"

	_ "modernc.org/sqlite"
)

var namePattern = regexp.MustCompile(`^fitness-\d{8}-\d{6}(-\d+)?\.db$`)

// Run writes a snapshot of d into dir and returns its path. VACUUM INTO takes a consistent copy while the server keeps
// working (a plain file copy of a WAL database can catch it mid-write). The copy is written under a temporary name and
// checked before it is renamed into place, so a half-written or damaged backup never looks like a good one.
func Run(d *sql.DB, dir string, at time.Time) (string, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return "", err
	}
	final := filepath.Join(dir, at.UTC().Format("fitness-20060102-150405")+".db")
	for i := 1; exists(final); i++ { // two in the same second must not overwrite each other
		final = filepath.Join(dir, fmt.Sprintf("%s-%d.db", at.UTC().Format("fitness-20060102-150405"), i))
	}
	tmp := final + ".tmp"
	os.Remove(tmp)
	if _, err := d.Exec(`VACUUM INTO ?`, tmp); err != nil {
		return "", fmt.Errorf("backup: %w", err)
	}
	if err := check(tmp); err != nil {
		os.Remove(tmp)
		return "", fmt.Errorf("backup failed its own check: %w", err)
	}
	if err := os.Rename(tmp, final); err != nil {
		return "", err
	}
	return final, nil
}

func exists(p string) bool { _, err := os.Stat(p); return err == nil }

// check opens a database file read-only and makes sure it is intact and is ours (it has the migrations table).
func check(path string) error {
	d, err := sql.Open("sqlite", "file:"+path+"?mode=ro")
	if err != nil {
		return err
	}
	defer d.Close()
	var res string
	if err := d.QueryRow(`PRAGMA integrity_check`).Scan(&res); err != nil {
		return err
	}
	if res != "ok" {
		return fmt.Errorf("integrity check: %s", res)
	}
	var n int
	if err := d.QueryRow(`SELECT COUNT(*) FROM schema_migrations`).Scan(&n); err != nil {
		return errors.New("this is not a Fitness server database")
	}
	return nil
}

// Prune deletes all but the newest `keep` backups in dir (by name, which sorts by time) and returns what it removed.
// Only files that look like our backups are touched. keep < 1 deletes nothing: never prune everything by mistake.
func Prune(dir string, keep int) ([]string, error) {
	entries, err := os.ReadDir(dir)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var names []string
	for _, e := range entries {
		if !e.IsDir() && namePattern.MatchString(e.Name()) {
			names = append(names, e.Name())
		}
	}
	sort.Strings(names)
	if keep < 1 || len(names) <= keep {
		return nil, nil
	}
	var removed []string
	for _, n := range names[:len(names)-keep] {
		if err := os.Remove(filepath.Join(dir, n)); err != nil {
			return removed, err
		}
		removed = append(removed, n)
	}
	return removed, nil
}

// NextRun is the next time it is `hour` o'clock (in now's time zone) after now. Exactly on the hour means tomorrow.
func NextRun(now time.Time, hour int) time.Time {
	next := time.Date(now.Year(), now.Month(), now.Day(), hour, 0, 0, 0, now.Location())
	if !next.After(now) {
		next = next.AddDate(0, 0, 1)
	}
	return next
}

// Nightly backs up every day at `hour` and prunes to `keep`, until ctx ends. Failures are logged and tried again the next night.
func Nightly(ctx context.Context, d *sql.DB, dir string, hour, keep int) {
	for {
		wait := time.Until(NextRun(time.Now(), hour))
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
		file, err := Run(d, dir, time.Now())
		if err != nil {
			log.Printf("nightly backup failed: %v", err)
			continue
		}
		removed, err := Prune(dir, keep)
		if err != nil {
			log.Printf("pruning old backups failed: %v", err)
		}
		log.Printf("backup written to %s (removed %d old)", file, len(removed))
	}
}

// Restore replaces the database at dst with the backup at src. The server must be stopped. The database being replaced
// is kept next to it (dst.before-restore-<time>), and its -wal and -shm files are removed so they cannot be applied to
// the restored copy. Returns the path of the kept old database ("" if there was none).
func Restore(src, dst string, at time.Time) (string, error) {
	if err := check(src); err != nil {
		return "", fmt.Errorf("%s cannot be restored: %w", src, err)
	}
	tmp := dst + ".restoring"
	if err := copyFile(src, tmp); err != nil {
		return "", err
	}
	aside := ""
	if exists(dst) {
		aside = fmt.Sprintf("%s.before-restore-%s", dst, at.UTC().Format("20060102-150405"))
		if err := os.Rename(dst, aside); err != nil {
			os.Remove(tmp)
			return "", err
		}
	}
	// The old database's journal files belong to the old database; with them left in place SQLite would replay them
	// into the restored one. Move them aside along with it.
	for _, ext := range []string{"-wal", "-shm"} {
		if exists(dst + ext) {
			if aside != "" {
				os.Rename(dst+ext, aside+ext)
			} else {
				os.Remove(dst + ext)
			}
		}
	}
	if err := os.Rename(tmp, dst); err != nil {
		return aside, err
	}
	return aside, nil
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.OpenFile(dst, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}

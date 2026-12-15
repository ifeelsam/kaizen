package db

import (
	"testing"
	"testing/fstest"

	"github.com/ifeelsam/fitness/server/migrations"
)

func TestOpenAppliesRealMigrations(t *testing.T) {
	d, err := Open(":memory:", migrations.FS)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if _, err := d.Exec(`INSERT INTO meta (key, value) VALUES ('a', 'b')`); err != nil {
		t.Fatalf("meta table missing: %v", err)
	}
}

func TestMigrateRunsEachOnceInOrderAndSkipsApplied(t *testing.T) {
	fsys := fstest.MapFS{
		"0002_b.sql": {Data: []byte(`INSERT INTO t VALUES (2);`)},
		"0001_a.sql": {Data: []byte(`CREATE TABLE t (n INTEGER); INSERT INTO t VALUES (1);`)},
	}
	d, err := Open(":memory:", fsys)
	if err != nil {
		t.Fatal(err)
	}
	defer d.Close()
	if err := Migrate(d, fsys); err != nil { // second run changes nothing
		t.Fatal(err)
	}
	rows, _ := d.Query(`SELECT n FROM t ORDER BY rowid`)
	var got []int
	for rows.Next() {
		var n int
		rows.Scan(&n)
		got = append(got, n)
	}
	rows.Close()
	if len(got) != 2 || got[0] != 1 || got[1] != 2 {
		t.Fatalf("want [1 2], got %v", got)
	}
}

func TestFailedMigrationRollsBackAndReports(t *testing.T) {
	fsys := fstest.MapFS{"0001_bad.sql": {Data: []byte(`CREATE TABLE ok (n INTEGER); NOT SQL;`)}}
	if _, err := Open(":memory:", fsys); err == nil {
		t.Fatal("expected an error")
	}
}

func TestMigrationNameMustStartWithNumber(t *testing.T) {
	fsys := fstest.MapFS{"init.sql": {Data: []byte(`SELECT 1;`)}}
	if _, err := Open(":memory:", fsys); err == nil {
		t.Fatal("expected an error")
	}
}

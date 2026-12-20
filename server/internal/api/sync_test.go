package api

import (
	"fmt"
	"testing"
	"time"

	"github.com/google/uuid"
)

const t0 = 1_797_300_000_000 // ms; a few hours before the test clock's start (see newEnv)

func rec(table, id string, updated int64, deleted bool, data map[string]any) map[string]any {
	return map[string]any{"table": table, "id": id, "updated_at": updated, "deleted": deleted, "data": data}
}

func newUUID() string { return uuid.Must(uuid.NewV7()).String() }

func (e *env) push(token string, records ...map[string]any) (int, PushResult) {
	e.t.Helper()
	var out PushResult
	st := e.call("POST", "/api/sync/push", token, map[string]any{"schema_version": SchemaVersion, "records": records}, &out)
	return st, out
}

func (e *env) pull(token string, since int64, limit int) PullResult {
	e.t.Helper()
	var out PullResult
	path := fmt.Sprintf("/api/sync/pull?schema_version=%d&since=%d", SchemaVersion, since)
	if limit > 0 {
		path += fmt.Sprintf("&limit=%d", limit)
	}
	if st := e.call("GET", path, token, nil, &out); st != 200 {
		e.t.Fatalf("pull status %d", st)
	}
	return out
}

func TestPushThenPullFromAnotherDevice(t *testing.T) {
	e := newEnv(t)
	phone := e.setup()
	var tablet Session
	e.call("POST", "/api/login", "", creds("sam", "hunter2hunter2", "Tablet"), &tablet)

	id := newUUID()
	st, res := e.push(phone, rec("weigh_ins", id, t0, false, map[string]any{"measured_at": t0, "weight_kg": 73.4, "source": "manual"}))
	if st != 200 || len(res.Results) != 1 || !res.Results[0].Applied || res.Results[0].Seq != 1 {
		t.Fatalf("push: %d %+v", st, res)
	}
	got := e.pull(tablet.Token, 0, 0)
	if len(got.Records) != 1 || got.HasMore || got.NextSeq != 1 {
		t.Fatalf("pull: %+v", got)
	}
	r := got.Records[0]
	if r.Table != WeighIns || r.Id != id || r.UpdatedAt != t0 || r.Deleted || *r.Seq != 1 || r.Data["weight_kg"] != 73.4 {
		t.Fatalf("record came back changed: %+v", r)
	}
	if again := e.pull(tablet.Token, got.NextSeq, 0); len(again.Records) != 0 || again.NextSeq != 1 {
		t.Fatalf("nothing new should be returned: %+v", again)
	}
}

func TestMeasurementsSync(t *testing.T) {
	e := newEnv(t)
	tok := e.setup()
	st, res := e.push(tok, rec("measurements", newUUID(), t0, false, map[string]any{"measured_at": t0, "kind": "waist", "value_cm": 84.5}))
	if st != 200 || len(res.Results) != 1 || !res.Results[0].Applied {
		t.Fatalf("push: %d %+v", st, res)
	}
	got := e.pull(tok, 0, 0)
	if len(got.Records) != 1 || got.Records[0].Table != Measurements || got.Records[0].Data["value_cm"] != 84.5 {
		t.Fatalf("pull: %+v", got)
	}
}

func TestPushingTheSameBatchTwiceChangesNothing(t *testing.T) {
	e := newEnv(t)
	tok := e.setup()
	batch := []map[string]any{
		rec("sets", newUUID(), t0, false, map[string]any{"reps": 8}),
		rec("sets", newUUID(), t0, false, map[string]any{"reps": 9}),
	}
	_, first := e.push(tok, batch...)
	_, second := e.push(tok, batch...)
	for i := range first.Results {
		if second.Results[i].Applied || second.Results[i].Seq != first.Results[i].Seq {
			t.Fatalf("repeat changed row %d: %+v vs %+v", i, first.Results[i], second.Results[i])
		}
	}
	if got := e.pull(tok, 0, 0); len(got.Records) != 2 || got.NextSeq != 2 {
		t.Fatalf("pull after repeat: %+v", got)
	}
}

func TestASetEditedAWeekLaterWinsAndAnOlderEditLosesWhenItArrivesLate(t *testing.T) {
	e := newEnv(t)
	tok := e.setup()
	id := newUUID()
	e.push(tok, rec("sets", id, t0, false, map[string]any{"reps": 8}))
	e.clk.advance(7 * 24 * time.Hour)
	_, res := e.push(tok, rec("sets", id, e.clk.now().UnixMilli()-1000, false, map[string]any{"reps": 10}))
	if !res.Results[0].Applied || res.Results[0].Seq != 2 {
		t.Fatalf("the later edit should apply and take the next seq: %+v", res.Results[0])
	}
	// A phone that was offline sends its older edit now.
	_, res = e.push(tok, rec("sets", id, t0+5, false, map[string]any{"reps": 9}))
	if res.Results[0].Applied || res.Results[0].Seq != 2 {
		t.Fatalf("the older edit must lose and report the winner's seq: %+v", res.Results[0])
	}
	got := e.pull(tok, 0, 0)
	if len(got.Records) != 1 || got.Records[0].Data["reps"] != 10.0 {
		t.Fatalf("server should hold the newest edit: %+v", got.Records)
	}
}

func TestADeletedSetStaysDeleted(t *testing.T) {
	e := newEnv(t)
	tok := e.setup()
	id := newUUID()
	e.push(tok, rec("sets", id, t0, false, map[string]any{"reps": 8}))
	e.push(tok, rec("sets", id, t0+10, true, map[string]any{"reps": 8}))
	// A device that never heard of the delete edits the set, with a newer timestamp.
	_, res := e.push(tok, rec("sets", id, t0+999, false, map[string]any{"reps": 12}))
	if res.Results[0].Applied {
		t.Fatal("an edit must not revive a deleted row")
	}
	got := e.pull(tok, 0, 0)
	if len(got.Records) != 1 || !got.Records[0].Deleted {
		t.Fatalf("the tombstone must stay: %+v", got.Records)
	}
	// The tombstone itself is a change other devices must be able to pull.
	if got.Records[0].Seq == nil || *got.Records[0].Seq != 2 {
		t.Fatalf("tombstone seq: %+v", got.Records[0].Seq)
	}
}

func TestEveryoneKeepsTheirOwnData(t *testing.T) {
	e := newEnv(t)
	admin := e.setup()
	alex := e.member(admin, "alex")
	e.push(admin, rec("meals", newUUID(), t0, false, map[string]any{"date": "2026-12-15"}))
	if got := e.pull(alex, 0, 0); len(got.Records) != 0 {
		t.Fatalf("alex can see the admin's meal: %+v", got.Records)
	}
	// Both can use the same row id without touching each other's copy; seq counts per person.
	id := newUUID()
	_, a := e.push(admin, rec("meals", id, t0, false, map[string]any{"note": "admin"}))
	_, b := e.push(alex, rec("meals", id, t0, false, map[string]any{"note": "alex"}))
	if a.Results[0].Seq != 2 || b.Results[0].Seq != 1 {
		t.Fatalf("seq per user: %d %d", a.Results[0].Seq, b.Results[0].Seq)
	}
	if got := e.pull(alex, 0, 0); len(got.Records) != 1 || got.Records[0].Data["note"] != "alex" {
		t.Fatalf("alex got %+v", got.Records)
	}
}

func TestPullPagesResumeFromTheCursor(t *testing.T) {
	e := newEnv(t)
	tok := e.setup()
	var all []map[string]any
	for i := 0; i < 1200; i++ {
		all = append(all, rec("sets", newUUID(), t0+int64(i), false, map[string]any{"i": i}))
	}
	for start := 0; start < len(all); start += 400 { // the app pushes in batches
		if st, _ := e.push(tok, all[start:start+400]...); st != 200 {
			t.Fatalf("push %d", st)
		}
	}
	var seen, cursor int64
	pages := 0
	for {
		page := e.pull(tok, cursor, 500)
		pages++
		seen += int64(len(page.Records))
		for i, r := range page.Records { // oldest first, no gaps within a page
			if *r.Seq != cursor+int64(i)+1 {
				t.Fatalf("page %d record %d has seq %d after cursor %d", pages, i, *r.Seq, cursor)
			}
		}
		cursor = page.NextSeq
		if !page.HasMore {
			break
		}
		if pages > 10 {
			t.Fatal("paging never ends")
		}
	}
	if seen != 1200 || pages != 3 || cursor != 1200 {
		t.Fatalf("saw %d in %d pages, cursor %d", seen, pages, cursor)
	}
	// An edit made after the cursor shows up on the next pull, and only that.
	e.push(tok, rec("sets", all[7]["id"].(string), t0+5000, false, map[string]any{"i": -1}))
	if got := e.pull(tok, cursor, 500); len(got.Records) != 1 || *got.Records[0].Seq != 1201 {
		t.Fatalf("expected only the edit: %+v", got.Records)
	}
}

func TestAFullPageThatIsTheLastOneHasNoMore(t *testing.T) {
	e := newEnv(t)
	tok := e.setup()
	e.push(tok, rec("sets", newUUID(), t0, false, map[string]any{}), rec("sets", newUUID(), t0, false, map[string]any{}))
	if p := e.pull(tok, 0, 2); len(p.Records) != 2 || p.HasMore {
		t.Fatalf("exactly one full page: %+v", p)
	}
	if p := e.pull(tok, 0, 1); len(p.Records) != 1 || !p.HasMore || p.NextSeq != 1 {
		t.Fatalf("first of two: %+v", p)
	}
}

func TestABadRecordRefusesTheWholeBatch(t *testing.T) {
	e := newEnv(t)
	tok := e.setup()
	good := rec("sets", newUUID(), t0, false, map[string]any{"reps": 1})
	future := e.clk.now().UnixMilli() + 3*24*3600*1000
	cases := []struct {
		name string
		bad  map[string]any
		code string
		http int
	}{
		{"unknown table", rec("exercises", newUUID(), t0, false, map[string]any{}), "bad_record", 400},
		{"not a uuid", rec("sets", "123", t0, false, map[string]any{}), "bad_record", 400},
		{"uppercase uuid", rec("sets", "01900000-0000-7000-8000-00000000000A", t0, false, map[string]any{}), "bad_record", 400},
		{"no timestamp", rec("sets", newUUID(), 0, false, map[string]any{}), "bad_record", 400},
		{"missing data", map[string]any{"table": "sets", "id": newUUID(), "updated_at": t0, "deleted": false}, "bad_record", 400},
		{"dated in the future", rec("sets", newUUID(), future, false, map[string]any{}), "clock_ahead", 422},
	}
	for _, c := range cases {
		st, code := e.code("POST", "/api/sync/push", tok, map[string]any{"schema_version": SchemaVersion, "records": []any{good, c.bad}})
		if st != c.http || code != c.code {
			t.Errorf("%s: got %d %s, want %d %s", c.name, st, code, c.http, c.code)
		}
	}
	if got := e.pull(tok, 0, 0); len(got.Records) != 0 {
		t.Fatalf("a refused batch stored %d rows", len(got.Records))
	}
}

func TestVersionMismatchesAskTheRightSideToUpdate(t *testing.T) {
	e := newEnv(t)
	tok := e.setup()
	for v, want := range map[int]string{MinSchemaVersion - 1: "app_too_old", SchemaVersion + 1: "server_too_old"} {
		if st, code := e.code("POST", "/api/sync/push", tok, map[string]any{"schema_version": v, "records": []any{}}); st != 426 || code != want {
			t.Errorf("push v%d: %d %s", v, st, code)
		}
		if st, code := e.code("GET", fmt.Sprintf("/api/sync/pull?schema_version=%d", v), tok, nil); st != 426 || code != want {
			t.Errorf("pull v%d: %d %s", v, st, code)
		}
	}
}

func TestSyncNeedsSignIn(t *testing.T) {
	e := newEnv(t)
	e.setup()
	if st := e.call("POST", "/api/sync/push", "", map[string]any{"schema_version": SchemaVersion, "records": []any{}}, nil); st != 401 {
		t.Fatalf("push: %d", st)
	}
	if st := e.call("GET", fmt.Sprintf("/api/sync/pull?schema_version=%d", SchemaVersion), "", nil, nil); st != 401 {
		t.Fatalf("pull: %d", st)
	}
}

func TestSyncingMarksTheDeviceAndShowsInTheMemberList(t *testing.T) {
	e := newEnv(t)
	admin := e.setup()
	alex := e.member(admin, "alex")
	lastSync := func() int64 {
		var users []User
		e.call("GET", "/api/users", admin, nil, &users)
		for _, u := range users {
			if u.Name == "alex" {
				return *u.LastSyncAt
			}
		}
		t.Fatal("alex missing")
		return -1
	}
	if lastSync() != 0 {
		t.Fatal("never synced should be 0")
	}
	e.clk.advance(3 * time.Hour)
	e.pull(alex, 0, 0)
	if want := e.clk.now().UnixMilli(); lastSync() != want {
		t.Fatalf("last sync %d, want %d", lastSync(), want)
	}
}

func TestLookingAtTheDataFromTheDashboardIsNotASync(t *testing.T) {
	e := newEnv(t)
	admin := e.setup()
	alex := e.member(admin, "alex")
	e.clk.advance(time.Hour)
	var out PullResult
	path := fmt.Sprintf("/api/sync/pull?schema_version=%d&observe=true", SchemaVersion)
	if st := e.call("GET", path, alex, nil, &out); st != 200 {
		t.Fatalf("pull: %d", st)
	}
	var users []User
	e.call("GET", "/api/users", admin, nil, &users)
	for _, u := range users {
		if u.Name == "alex" && *u.LastSyncAt != 0 {
			t.Fatalf("an observing read counted as a sync: %d", *u.LastSyncAt)
		}
	}
}

func TestRemovingAMemberErasesTheirData(t *testing.T) {
	e := newEnv(t)
	admin := e.setup()
	alex := e.member(admin, "alex")
	e.push(alex, rec("meals", newUUID(), t0, false, map[string]any{"note": "secret"}))
	var users []User
	e.call("GET", "/api/users", admin, nil, &users)
	for _, u := range users {
		if u.Name == "alex" {
			e.call("DELETE", "/api/users/"+u.Id, admin, nil, nil)
		}
	}
	alex2 := e.member(admin, "alex")
	if got := e.pull(alex2, 0, 0); len(got.Records) != 0 {
		t.Fatalf("a new member with the same name inherited the old data: %+v", got.Records)
	}
	var n int
	e.s.DB.QueryRow(`SELECT COUNT(*) FROM records`).Scan(&n)
	if n != 0 {
		t.Fatalf("%d records left behind", n)
	}
}

package sync

import (
	"encoding/json"
	"os"
	"testing"
)

const week = 7 * 24 * 3600 * 1000

type caseRow struct {
	UpdatedAt int64          `json:"updated_at"`
	Deleted   bool           `json:"deleted"`
	Data      map[string]any `json:"data"`
}

func (c *caseRow) row() *Row {
	if c == nil {
		return nil
	}
	b, _ := json.Marshal(c.Data)
	return &Row{Table: "sets", ID: "01900000-0000-7000-8000-000000000001", UpdatedAt: c.UpdatedAt, Deleted: c.Deleted, Data: b}
}

// The cases live in api/merge-cases.json, shared with the app's tests, so both sides keep to one rule.
func TestMergeSharedCases(t *testing.T) {
	raw, err := os.ReadFile("../../../api/merge-cases.json")
	if err != nil {
		t.Fatal(err)
	}
	var file struct {
		Cases []struct {
			Name    string   `json:"name"`
			Have    *caseRow `json:"have"`
			In      caseRow  `json:"in"`
			Changed bool     `json:"changed"`
			Keep    caseRow  `json:"keep"`
		} `json:"cases"`
	}
	if err := json.Unmarshal(raw, &file); err != nil {
		t.Fatal(err)
	}
	if len(file.Cases) < 10 {
		t.Fatalf("only %d cases loaded", len(file.Cases))
	}
	for _, c := range file.Cases {
		t.Run(c.Name, func(t *testing.T) {
			keep, changed := Merge(c.Have.row(), *c.In.row())
			want := c.Keep.row()
			if changed != c.Changed || keep.UpdatedAt != want.UpdatedAt || keep.Deleted != want.Deleted || string(keep.Data) != string(want.Data) {
				t.Errorf("got %s deleted=%v updated=%d changed=%v; want %s deleted=%v updated=%d changed=%v",
					keep.Data, keep.Deleted, keep.UpdatedAt, changed, want.Data, want.Deleted, want.UpdatedAt, c.Changed)
			}
		})
	}
}

func row(updated int64, deleted bool, data string) Row {
	return Row{Table: "sets", ID: "01900000-0000-7000-8000-000000000001", UpdatedAt: updated, Deleted: deleted, Data: []byte(data)}
}

// Whatever order two devices' writes arrive in, the server ends in the same state.
func TestMergeIsOrderIndependentForDifferentTimestamps(t *testing.T) {
	const t0 = 1_800_000_000_000
	edits := []Row{row(t0, false, `{"a":1}`), row(t0+10, false, `{"a":2}`), row(t0+20, true, `{"a":3}`), row(t0+30, false, `{"a":4}`)}
	final := func(order []int) Row {
		var have *Row
		for _, i := range order {
			keep, _ := Merge(have, edits[i])
			have = &keep
		}
		return *have
	}
	want := final([]int{0, 1, 2, 3})
	if !want.Deleted {
		t.Fatal("the delete must win over the later edit")
	}
	perms := [][]int{{3, 2, 1, 0}, {2, 0, 3, 1}, {1, 3, 0, 2}, {2, 3, 1, 0}, {0, 2, 1, 3}}
	for _, p := range perms {
		got := final(p)
		if got.Deleted != want.Deleted || string(got.Data) != string(want.Data) || got.UpdatedAt != want.UpdatedAt {
			t.Errorf("order %v ended as %+v, want %+v", p, got, want)
		}
	}
}

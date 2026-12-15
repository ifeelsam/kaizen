package sync

import "testing"

const week = 7 * 24 * 3600 * 1000

func row(updated int64, deleted bool, data string) Row {
	return Row{Table: "sets", ID: "01900000-0000-7000-8000-000000000001", UpdatedAt: updated, Deleted: deleted, Data: []byte(data)}
}

func TestMerge(t *testing.T) {
	const t0 = 1_800_000_000_000
	cases := []struct {
		name        string
		have        *Row
		in          Row
		wantChanged bool
		wantData    string
		wantDeleted bool
		wantUpdated int64
	}{
		{"a new row is stored", nil, row(t0, false, `{"reps":8}`), true, `{"reps":8}`, false, t0},
		{"the same row sent twice changes nothing", p(row(t0, false, `{"reps":8}`)), row(t0, false, `{"reps":8}`), false, `{"reps":8}`, false, t0},
		{"a set edited a week later wins", p(row(t0, false, `{"reps":8}`)), row(t0+week, false, `{"reps":9}`), true, `{"reps":9}`, false, t0 + week},
		{"an older edit arriving late is ignored", p(row(t0+week, false, `{"reps":9}`)), row(t0, false, `{"reps":8}`), false, `{"reps":9}`, false, t0 + week},
		{"same timestamp, different data: the stored one stays", p(row(t0, false, `{"reps":8}`)), row(t0, false, `{"reps":99}`), false, `{"reps":8}`, false, t0},
		{"a delete beats an older edit", p(row(t0, false, `{"reps":8}`)), row(t0+1, true, `{"reps":8}`), true, `{"reps":8}`, true, t0 + 1},
		{"a delete beats a NEWER edit that was already stored", p(row(t0+week, false, `{"reps":9}`)), row(t0, true, `{"reps":8}`), true, `{"reps":8}`, true, t0 + week},
		{"an edit never revives a deleted row, even a newer one", p(row(t0, true, `{"reps":8}`)), row(t0+week, false, `{"reps":9}`), false, `{"reps":8}`, true, t0},
		{"a deleted row stays deleted when the delete arrives again", p(row(t0, true, `{"reps":8}`)), row(t0, true, `{"reps":8}`), false, `{"reps":8}`, true, t0},
		{"a later delete replaces an earlier one", p(row(t0, true, `{"reps":8}`)), row(t0+5, true, `{"reps":8,"note":"x"}`), true, `{"reps":8,"note":"x"}`, true, t0 + 5},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			keep, changed := Merge(c.have, c.in)
			if changed != c.wantChanged {
				t.Errorf("changed = %v, want %v", changed, c.wantChanged)
			}
			if string(keep.Data) != c.wantData || keep.Deleted != c.wantDeleted || keep.UpdatedAt != c.wantUpdated {
				t.Errorf("kept %s deleted=%v updated=%d; want %s deleted=%v updated=%d", keep.Data, keep.Deleted, keep.UpdatedAt, c.wantData, c.wantDeleted, c.wantUpdated)
			}
		})
	}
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
		if got.Deleted != want.Deleted || string(got.Data) != string(want.Data) {
			t.Errorf("order %v ended as %+v, want %+v", p, got, want)
		}
	}
}

func p(r Row) *Row { return &r }

package api

import (
	"testing"
	"time"
)

func TestSetupHappensOnceAndOnlyOnce(t *testing.T) {
	e := newEnv(t)
	var st struct {
		NeedsSetup bool `json:"needs_setup"`
	}
	e.call("GET", "/api/setup", "", nil, &st)
	if !st.NeedsSetup {
		t.Fatal("fresh server should need setup")
	}
	if c, code := e.code("POST", "/api/setup", "", creds("sam", "short", "x")); c != 400 || code != "bad_password" {
		t.Fatalf("short password: %d %s", c, code)
	}
	if c, code := e.code("POST", "/api/setup", "", creds("  ", "longenough1", "x")); c != 400 || code != "bad_name" {
		t.Fatalf("blank name: %d %s", c, code)
	}
	var s Session
	if c := e.call("POST", "/api/setup", "", creds("  Sam ", "longenough1", "Pixel"), &s); c != 200 {
		t.Fatalf("setup: %d", c)
	}
	if !s.User.IsAdmin || s.User.Name != "Sam" || s.Token == "" || !s.Device.Current {
		t.Fatalf("unexpected session: %+v", s)
	}
	if c, code := e.code("POST", "/api/setup", "", creds("evil", "longenough1", "x")); c != 409 || code != "already_set_up" {
		t.Fatalf("second setup must be refused: %d %s", c, code)
	}
	e.call("GET", "/api/setup", "", nil, &st)
	if st.NeedsSetup {
		t.Fatal("setup should be done")
	}
}

func TestNoTokenOrABadTokenIsRefused(t *testing.T) {
	e := newEnv(t)
	e.setup()
	for _, tok := range []string{"", "garbage", "Bearer"} {
		if c, code := e.code("GET", "/api/me", tok, nil); c != 401 || code != "unauthorized" {
			t.Fatalf("token %q: %d %s", tok, c, code)
		}
	}
}

func TestLogin(t *testing.T) {
	e := newEnv(t)
	e.setup()
	var s Session
	if c := e.call("POST", "/api/login", "", creds("SAM", "hunter2hunter2", "Tablet"), &s); c != 200 {
		t.Fatalf("name should match ignoring case: %d", c)
	}
	var me User
	if c := e.call("GET", "/api/me", s.Token, nil, &me); c != 200 || me.Name != "sam" || !me.IsAdmin {
		t.Fatalf("me: %d %+v", c, me)
	}
	// A wrong password and an unknown name look the same, so names cannot be probed.
	c1, code1 := e.code("POST", "/api/login", "", creds("sam", "wrong-password", "x"))
	c2, code2 := e.code("POST", "/api/login", "", creds("nobody", "wrong-password", "x"))
	if c1 != 401 || c2 != 401 || code1 != "bad_credentials" || code2 != "bad_credentials" {
		t.Fatalf("got %d %s / %d %s", c1, code1, c2, code2)
	}
}

func TestTenWrongPasswordsLockTheNameForAWhile(t *testing.T) {
	e := newEnv(t)
	e.setup()
	for i := 0; i < 10; i++ {
		e.call("POST", "/api/login", "", creds("sam", "wrong-password", "x"), nil)
	}
	// Even the right password is refused while locked, or guessing would just continue after the lock.
	if c, code := e.code("POST", "/api/login", "", creds("sam", "hunter2hunter2", "x")); c != 429 || code != "too_many_attempts" {
		t.Fatalf("expected lock, got %d %s", c, code)
	}
	e.clk.advance(16 * time.Minute)
	if c := e.call("POST", "/api/login", "", creds("sam", "hunter2hunter2", "x"), nil); c != 200 {
		t.Fatalf("lock should lift after the window: %d", c)
	}
}

func TestASuccessfulLoginResetsTheCount(t *testing.T) {
	e := newEnv(t)
	e.setup()
	for round := 0; round < 3; round++ {
		for i := 0; i < 9; i++ {
			e.call("POST", "/api/login", "", creds("sam", "wrong-password", "x"), nil)
		}
		if c := e.call("POST", "/api/login", "", creds("sam", "hunter2hunter2", "x"), nil); c != 200 {
			t.Fatalf("round %d: %d", round, c)
		}
	}
}

func TestDevicesListRevokeAndLogout(t *testing.T) {
	e := newEnv(t)
	phone := e.setup()
	var tablet Session
	e.call("POST", "/api/login", "", creds("sam", "hunter2hunter2", "Tablet"), &tablet)

	var devs []Device
	e.call("GET", "/api/devices", phone, nil, &devs)
	if len(devs) != 2 {
		t.Fatalf("want 2 devices, got %d", len(devs))
	}
	for _, d := range devs {
		if d.Current != (d.Name == "Pixel") {
			t.Fatalf("current flag wrong: %+v", d)
		}
	}
	// Revoking the tablet kills its token at once; the phone keeps working.
	if c := e.call("DELETE", "/api/devices/"+tablet.Device.Id, phone, nil, nil); c != 204 {
		t.Fatalf("revoke: %d", c)
	}
	if c := e.call("GET", "/api/me", tablet.Token, nil, nil); c != 401 {
		t.Fatalf("revoked token still works: %d", c)
	}
	if c := e.call("GET", "/api/me", phone, nil, nil); c != 200 {
		t.Fatalf("phone should still work: %d", c)
	}
	if c := e.call("DELETE", "/api/devices/"+tablet.Device.Id, phone, nil, nil); c != 404 {
		t.Fatalf("second revoke should be 404: %d", c)
	}
	if c := e.call("POST", "/api/logout", phone, nil, nil); c != 204 {
		t.Fatalf("logout: %d", c)
	}
	if c := e.call("GET", "/api/me", phone, nil, nil); c != 401 {
		t.Fatalf("logged-out token still works: %d", c)
	}
}

func TestYouCannotRevokeSomeoneElsesDevice(t *testing.T) {
	e := newEnv(t)
	admin := e.setup()
	alex := e.member(admin, "alex")
	var devs []Device
	e.call("GET", "/api/devices", alex, nil, &devs)
	if c := e.call("DELETE", "/api/devices/"+devs[0].Id, admin, nil, nil); c != 404 {
		t.Fatalf("admin revoking a member's device must be refused: %d", c)
	}
	if c := e.call("GET", "/api/me", alex, nil, nil); c != 200 {
		t.Fatalf("alex's token should be untouched: %d", c)
	}
}

func TestOnlyTheAdminSeesMembersAndInvites(t *testing.T) {
	e := newEnv(t)
	admin := e.setup()
	alex := e.member(admin, "alex")
	for _, p := range [][2]string{{"GET", "/api/users"}, {"GET", "/api/invites"}, {"POST", "/api/invites"}, {"DELETE", "/api/users/x"}, {"DELETE", "/api/invites/x"}} {
		if c, code := e.code(p[0], p[1], alex, nil); c != 403 || code != "forbidden" {
			t.Fatalf("%s %s as a member: %d %s", p[0], p[1], c, code)
		}
		if c := e.call(p[0], p[1], "", nil, nil); c != 401 {
			t.Fatalf("%s %s signed out: %d", p[0], p[1], c)
		}
	}
	var users []User
	e.call("GET", "/api/users", admin, nil, &users)
	if len(users) != 2 || !users[0].IsAdmin || users[1].Name != "alex" || users[1].LastSyncAt == nil {
		t.Fatalf("unexpected users: %+v", users)
	}
}

func TestInvitesAreSingleUseAndExpireAfterSevenDays(t *testing.T) {
	e := newEnv(t)
	admin := e.setup()
	var inv InviteCreated
	e.call("POST", "/api/invites", admin, nil, &inv)
	if want := "https://fit.example.com/invite/" + inv.Token; inv.Url != want {
		t.Fatalf("url %q, want %q", inv.Url, want)
	}
	if inv.Invite.ExpiresAt-inv.Invite.CreatedAt != 7*24*3600*1000 {
		t.Fatalf("lifetime: %d", inv.Invite.ExpiresAt-inv.Invite.CreatedAt)
	}
	var pending []Invite
	e.call("GET", "/api/invites", admin, nil, &pending)
	if len(pending) != 1 {
		t.Fatalf("want 1 pending, got %d", len(pending))
	}
	join := func(name string) (int, string) {
		return e.code("POST", "/api/invites/accept", "", map[string]string{"invite_token": inv.Token, "name": name, "password": "password-" + name, "device_name": "p"})
	}
	if c, _ := join("alex"); c != 200 {
		t.Fatalf("first use: %d", c)
	}
	if c, code := join("blake"); c != 410 || code != "invite_invalid" {
		t.Fatalf("second use: %d %s", c, code)
	}
	e.call("GET", "/api/invites", admin, nil, &pending)
	if len(pending) != 0 {
		t.Fatal("a used invite must leave the pending list")
	}

	var old InviteCreated
	e.call("POST", "/api/invites", admin, nil, &old)
	e.clk.advance(7*24*time.Hour + time.Minute)
	if c, code := e.code("POST", "/api/invites/accept", "", map[string]string{"invite_token": old.Token, "name": "late", "password": "password-late", "device_name": "p"}); c != 410 || code != "invite_invalid" {
		t.Fatalf("expired: %d %s", c, code)
	}
	if c, code := e.code("POST", "/api/invites/accept", "", map[string]string{"invite_token": "made-up", "name": "x", "password": "password-x", "device_name": "p"}); c != 410 || code != "invite_invalid" {
		t.Fatalf("unknown: %d %s", c, code)
	}
}

func TestAnInviteSaysWhoSentItUntilItIsUsedOrExpires(t *testing.T) {
	e := newEnv(t)
	admin := e.setup()
	var a, b InviteCreated
	e.call("POST", "/api/invites", admin, nil, &a)
	e.call("POST", "/api/invites", admin, nil, &b)
	who := func(token string) string { return e.s.Inviter(t.Context(), token) }
	if who(a.Token) == "" || who(a.Token) != who(a.Token) {
		t.Fatalf("looking twice should give the name twice: %q", who(a.Token))
	}
	if who("made-up") != "" {
		t.Fatal("an unknown invite named someone")
	}
	if c, _ := e.code("POST", "/api/invites/accept", "", map[string]string{"invite_token": a.Token, "name": "alex", "password": "password-1", "device_name": "p"}); c != 200 {
		t.Fatalf("looking used the invite up: %d", c)
	}
	if who(a.Token) != "" {
		t.Fatal("a used invite still names someone")
	}
	e.clk.advance(7*24*time.Hour + time.Minute)
	if who(b.Token) != "" {
		t.Fatal("an expired invite still names someone")
	}
}

func TestATakenNameDoesNotBurnTheInvite(t *testing.T) {
	e := newEnv(t)
	admin := e.setup()
	var inv InviteCreated
	e.call("POST", "/api/invites", admin, nil, &inv)
	body := func(name string) map[string]string {
		return map[string]string{"invite_token": inv.Token, "name": name, "password": "password-1", "device_name": "p"}
	}
	if c, code := e.code("POST", "/api/invites/accept", "", body("SAM")); c != 409 || code != "name_taken" {
		t.Fatalf("name taken (ignoring case): %d %s", c, code)
	}
	if c, _ := e.code("POST", "/api/invites/accept", "", body("alex")); c != 200 {
		t.Fatalf("the invite should still work with another name: %d", c)
	}
}

func TestCancelAnInvite(t *testing.T) {
	e := newEnv(t)
	admin := e.setup()
	var inv InviteCreated
	e.call("POST", "/api/invites", admin, nil, &inv)
	if c := e.call("DELETE", "/api/invites/"+inv.Invite.Id, admin, nil, nil); c != 204 {
		t.Fatalf("cancel: %d", c)
	}
	if c, _ := e.code("POST", "/api/invites/accept", "", map[string]string{"invite_token": inv.Token, "name": "alex", "password": "password-1", "device_name": "p"}); c != 410 {
		t.Fatalf("cancelled invite worked: %d", c)
	}
	if c := e.call("DELETE", "/api/invites/"+inv.Invite.Id, admin, nil, nil); c != 404 {
		t.Fatalf("second cancel: %d", c)
	}
}

func TestRemovingAMemberSignsTheirPhonesOutAndFreesTheName(t *testing.T) {
	e := newEnv(t)
	admin := e.setup()
	alex := e.member(admin, "alex")
	var users []User
	e.call("GET", "/api/users", admin, nil, &users)
	var alexID, adminID string
	for _, u := range users {
		if u.Name == "alex" {
			alexID = u.Id
		} else {
			adminID = u.Id
		}
	}
	if c, code := e.code("DELETE", "/api/users/"+adminID, admin, nil); c != 400 || code != "cannot_remove_self" {
		t.Fatalf("self-removal: %d %s", c, code)
	}
	if c := e.call("DELETE", "/api/users/"+alexID, admin, nil, nil); c != 204 {
		t.Fatalf("remove: %d", c)
	}
	if c := e.call("GET", "/api/me", alex, nil, nil); c != 401 {
		t.Fatalf("removed member's phone still signed in: %d", c)
	}
	if c := e.call("DELETE", "/api/users/"+alexID, admin, nil, nil); c != 404 {
		t.Fatalf("second removal: %d", c)
	}
	e.member(admin, "alex") // the name is free again
}

// The contract is what decides who may call what. If someone adds an operation without `security`, it would be
// open to the world, so this list of open operations has to be edited on purpose.
func TestOnlyTheIntendedOperationsAreOpen(t *testing.T) {
	rules, err := accessRules()
	if err != nil {
		t.Fatal(err)
	}
	want := map[string]bool{"GetHealth": true, "GetSetup": true, "PostSetup": true, "PostLogin": true, "AcceptInvite": true}
	for op, a := range rules {
		if (a == open) != want[op] {
			t.Errorf("operation %s: open=%v, expected open=%v", op, a == open, want[op])
		}
	}
	if len(rules) < 18 {
		t.Errorf("only %d operations found in the contract", len(rules))
	}
}

func TestBadJSONIsA400WithTheContractsErrorShape(t *testing.T) {
	e := newEnv(t)
	if c, code := e.code("POST", "/api/login", "", "not an object"); c != 400 || code != "bad_request" {
		t.Fatalf("%d %s", c, code)
	}
}

func TestDeletingYourOwnAccountTakesYourDataAndPhonesAndNobodyElses(t *testing.T) {
	e := newEnv(t)
	admin := e.setup()
	alex := e.member(admin, "alex")
	jo := e.member(admin, "jo")
	e.push(alex, rec("weigh_ins", newUUID(), t0, false, map[string]any{"measured_at": t0, "weight_kg": 80}))
	e.push(jo, rec("weigh_ins", newUUID(), t0, false, map[string]any{"measured_at": t0, "weight_kg": 70}))

	if c := e.call("DELETE", "/api/me", alex, nil, nil); c != 204 {
		t.Fatalf("delete: %d", c)
	}
	if c := e.call("GET", "/api/me", alex, nil, nil); c != 401 {
		t.Fatalf("the phone is still signed in: %d", c)
	}
	var n int
	if err := e.s.DB.QueryRow("SELECT COUNT(*) FROM records WHERE user_id NOT IN (SELECT id FROM users)").Scan(&n); err != nil || n != 0 {
		t.Fatalf("orphan records %d %v", n, err)
	}
	if got := e.pull(jo, 0, 0); len(got.Records) != 1 {
		t.Fatalf("someone else's data changed: %d records", len(got.Records))
	}
	e.member(admin, "alex") // the name is free again
}

func TestTheOnlyAdminCannotDeleteThemselvesWhileOthersAreOnTheServer(t *testing.T) {
	e := newEnv(t)
	admin := e.setup()
	e.member(admin, "alex")
	if c, code := e.code("DELETE", "/api/me", admin, nil); c != 409 || code != "last_admin" {
		t.Fatalf("%d %s", c, code)
	}
	if c := e.call("GET", "/api/me", admin, nil, nil); c != 200 {
		t.Fatalf("admin was signed out: %d", c)
	}
}

func TestTheOnlyPersonOnAServerCanDeleteThemselvesAndTheServerIsNewAgain(t *testing.T) {
	e := newEnv(t)
	admin := e.setup()
	if c := e.call("DELETE", "/api/me", admin, nil, nil); c != 204 {
		t.Fatalf("delete: %d", c)
	}
	var s struct {
		NeedsSetup bool `json:"needs_setup"`
	}
	e.call("GET", "/api/setup", "", nil, &s)
	if !s.NeedsSetup {
		t.Fatal("the server should offer first-time setup again")
	}
}

package auth

import "testing"

func init() { Iterations = 1000 }

func TestPasswordRoundTrip(t *testing.T) {
	h, err := HashPassword("correct horse")
	if err != nil {
		t.Fatal(err)
	}
	if !CheckPassword("correct horse", h) {
		t.Fatal("right password rejected")
	}
	if CheckPassword("correct horsf", h) || CheckPassword("", h) {
		t.Fatal("wrong password accepted")
	}
}

func TestSameKeyUsesDifferentSalts(t *testing.T) {
	a, _ := HashPassword("same")
	b, _ := HashPassword("same")
	if a == b {
		t.Fatal("hashes should differ by salt")
	}
}

func TestOldHashesStillVerifyAfterTheFactorChanges(t *testing.T) {
	h, _ := HashPassword("pw-123456")
	Iterations = 2000
	defer func() { Iterations = 1000 }()
	if !CheckPassword("pw-123456", h) {
		t.Fatal("hash made with the old factor no longer verifies")
	}
}

func TestMalformedHashNeverMatches(t *testing.T) {
	for _, h := range []string{"", "x", "pbkdf2-sha256$a$b$c", "pbkdf2-sha256$0$AA$AA", "md5$1$AA$AA", "pbkdf2-sha256$10$!!$!!"} {
		if CheckPassword("anything", h) {
			t.Fatalf("matched %q", h)
		}
	}
}

func TestTokens(t *testing.T) {
	tok, hash := NewToken()
	if len(tok) < 40 || HashToken(tok) != hash {
		t.Fatalf("bad token or hash: %q %q", tok, hash)
	}
	tok2, _ := NewToken()
	if tok == tok2 {
		t.Fatal("tokens repeat")
	}
}

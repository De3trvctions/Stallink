package auth

import (
	"bytes"
	"testing"
)

func TestPasswordAndToken(t *testing.T) {
	if _, err := HashPassword("short"); err == nil {
		t.Fatal("expected error for short password")
	}
	hash, err := HashPassword("strong-pass-123")
	if err != nil {
		t.Fatalf("HashPassword: %v", err)
	}
	if !CheckPassword(hash, "strong-pass-123") {
		t.Fatal("expected CheckPassword to succeed")
	}
	if CheckPassword(hash, "wrong-pass") {
		t.Fatal("expected CheckPassword to fail for wrong password")
	}

	plain, digest, err := NewToken()
	if err != nil {
		t.Fatalf("NewToken: %v", err)
	}
	parsed, err := HashToken(plain)
	if err != nil {
		t.Fatalf("HashToken: %v", err)
	}
	if !bytes.Equal(digest, parsed) {
		t.Fatal("token digest mismatch")
	}
	if _, err := HashToken("not-valid-base64"); err == nil {
		t.Fatal("expected invalid token error")
	}
}

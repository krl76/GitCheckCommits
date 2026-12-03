package keyring

import "testing"

func TestMemoryStoreLifecycle(t *testing.T) {
	s := NewMemoryStore()
	if _, err := s.Get(42); err != ErrNotFound {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
	if err := s.Set(42, "ghp_secret123"); err != nil {
		t.Fatalf("Set failed: %v", err)
	}
	got, err := s.Get(42)
	if err != nil || got != "ghp_secret123" {
		t.Fatalf("Get mismatch: got %q, err %v", got, err)
	}
	if err := s.Delete(42); err != nil {
		t.Fatalf("Delete failed: %v", err)
	}
	if _, err := s.Get(42); err != ErrNotFound {
		t.Fatalf("expected ErrNotFound after delete, got %v", err)
	}
}

package identity

import (
	"testing"

	"github.com/krl76/GitCheckCommits/internal/store"
)

func TestParseMailmap(t *testing.T) {
	raw := `
# Comment
Alice Smith <alice@company.com> <alice@old.com>
Bob Jones <bob@company.com> Old Bob <bob@personal.org>
<carol@company.com> <carol@gmail.com>
`

	entries := ParseMailmap(raw)
	if len(entries) != 3 {
		t.Fatalf("expected 3 entries, got %d: %+v", len(entries), entries)
	}
	if entries[0].ProperName != "Alice Smith" || entries[0].ProperEmail != "alice@company.com" || entries[0].CommitEmail != "alice@old.com" {
		t.Fatalf("unexpected entry[0]: %+v", entries[0])
	}
	if entries[1].CommitEmail != "bob@personal.org" {
		t.Fatalf("unexpected entry[1]: %+v", entries[1])
	}
	if entries[2].ProperName != "carol@company.com" || entries[2].ProperEmail != "carol@company.com" || entries[2].CommitEmail != "carol@gmail.com" {
		t.Fatalf("unexpected entry[2]: %+v", entries[2])
	}
}

func TestSuggestDuplicatesAndResolver(t *testing.T) {
	raw := []store.RawAuthorIdentity{
		{EmailNorm: "krl76@gmail.com", LatestName: "krl76", CommitCount: 40},
		{EmailNorm: "12345+krl76@users.noreply.github.com", LatestName: "Kirill", CommitCount: 20},
		{EmailNorm: "alice@work.com", LatestName: "Alice Dev", CommitCount: 10},
		{EmailNorm: "alice@home.com", LatestName: "Alice Dev", CommitCount: 5},
		{EmailNorm: "unique@other.com", LatestName: "Unique", CommitCount: 3},
	}
	suggestions := SuggestDuplicates(raw, nil)
	if len(suggestions) != 2 {
		t.Fatalf("expected 2 duplicate suggestions, got %d: %+v", len(suggestions), suggestions)
	}

	// Verify deterministic ordering across repeated calls.
	for i := 0; i < 10; i++ {
		again := SuggestDuplicates(raw, nil)
		if len(again) != len(suggestions) {
			t.Fatalf("non-deterministic suggestion count")
		}
		for j := range suggestions {
			if suggestions[j].Reason != again[j].Reason || suggestions[j].SuggestedName != again[j].SuggestedName || len(suggestions[j].Emails) != len(again[j].Emails) {
				t.Fatalf("non-deterministic suggestions[%d]: %+v vs %+v", j, suggestions[j], again[j])
			}
			for k := range suggestions[j].Emails {
				if suggestions[j].Emails[k] != again[j].Emails[k] {
					t.Fatalf("non-deterministic email order at [%d][%d]: %q vs %q", j, k, suggestions[j].Emails[k], again[j].Emails[k])
				}
			}
		}
	}

	res := NewResolver([]store.AliasGroup{
		{ID: 7, CanonicalName: "krl76", CanonicalEmail: "krl76@gmail.com", MemberEmails: []string{"krl76@gmail.com", "12345+krl76@users.noreply.github.com"}},
	})
	a1 := res.Resolve("12345+krl76@users.noreply.github.com", "Kirill")
	a2 := res.Resolve("krl76@gmail.com", "krl76")
	if a1.Key != a2.Key || a1.DisplayName != "krl76" || a1.GroupID != 7 {
		t.Fatalf("expected merged identity, got a1=%+v a2=%+v", a1, a2)
	}

	// Already-grouped identities should not be suggested again.
	afterGroup := SuggestDuplicates(raw, []store.AliasGroup{
		{ID: 7, CanonicalName: "krl76", CanonicalEmail: "krl76@gmail.com", MemberEmails: []string{"krl76@gmail.com", "12345+krl76@users.noreply.github.com"}},
	})
	if len(afterGroup) != 1 {
		t.Fatalf("expected 1 suggestion after grouping krl76, got %d: %+v", len(afterGroup), afterGroup)
	}

	// Unmatched email falls back to email:<norm>.
	u := res.Resolve("Alice@Work.COM ", "")
	if u.Key != "email:alice@work.com" || u.DisplayName != "alice@work.com" || u.GroupID != 0 {
		t.Fatalf("unexpected fallback resolution: %+v", u)
	}
}

func TestBuildAvatarCandidates(t *testing.T) {
	// Grouped user with noreply + regular email prioritizes noreply GitHub ID/handle, then displayName, then Gravatar.
	cands := BuildAvatarCandidates("krl76", "krl76@gmail.com", []string{"krl76@gmail.com", "99721154+krl76@users.noreply.github.com"})
	if len(cands) < 3 {
		t.Fatalf("expected >= 3 candidates, got %v", cands)
	}
	if cands[0] != "https://avatars.githubusercontent.com/u/99721154?s=80" {
		t.Fatalf("expected noreply numeric ID avatar first, got %q", cands[0])
	}
	if cands[1] != "https://github.com/krl76.png?size=80" {
		t.Fatalf("expected github username avatar second, got %q", cands[1])
	}

	// Non-noreply user with GitHub-like handle gets github/<handle>.png before Gravatar.
	sea := BuildAvatarCandidates("seaG7", "neyro.yt@gmail.com", nil)
	if len(sea) != 2 || sea[0] != "https://github.com/seaG7.png?size=80" {
		t.Fatalf("unexpected candidates for seaG7: %v", sea)
	}
}

func TestResolverFallsBackWhenCanonicalNameIsEmail(t *testing.T) {
	res := NewResolver([]store.AliasGroup{
		{
			ID:             2,
			CanonicalName:  "neyro.yt@gmail.com",
			CanonicalEmail: "neyro.yt@gmail.com",
			MemberEmails:   []string{"neyro.yt@gmail.com", "141856380+seag7@users.noreply.github.com"},
		},
	})
	got := res.Resolve("neyro.yt@gmail.com", "seaG7")
	if got.DisplayName != "seaG7" {
		t.Fatalf("expected fallback DisplayName seaG7 when canonical name is an email, got %q", got.DisplayName)
	}
	foundGithub := false
	for _, u := range got.AvatarCandidates {
		if u == "https://github.com/seaG7.png?size=80" {
			foundGithub = true
		}
	}
	if !foundGithub {
		t.Fatalf("expected github avatar for seaG7 in candidates, got %v", got.AvatarCandidates)
	}
}

package filter

import (
	"testing"

	"github.com/krl76/GitCheckCommits/internal/store"
)

func TestNoiseMatcher(t *testing.T) {
	m := NewMatcher(store.DefaultNoisePresets)
	noisy := []string{
		"package-lock.json",
		"frontend/package-lock.json",
		"vendor/github.com/foo/bar.go",
		"dist/bundle.js",
		"assets/app.min.js",
		"api/proto/service.pb.go",
		`.\frontend\package-lock.json`,
	}
	for _, p := range noisy {
		if !m.IsNoisy(p) {
			t.Errorf("expected %q to be noisy", p)
		}
	}

	clean := []string{
		"internal/analytics/engine.go",
		"frontend/src/App.tsx",
		"README.md",
		"package.json",
	}
	for _, p := range clean {
		if m.IsNoisy(p) {
			t.Errorf("expected %q to be clean", p)
		}
	}

	disabled := NewMatcher([]store.NoiseRule{
		{Pattern: "**/package-lock.json", Enabled: false},
	})
	if disabled.IsNoisy("package-lock.json") {
		t.Errorf("disabled rule should not match")
	}

	var nilMatcher *Matcher
	if nilMatcher.IsNoisy("package-lock.json") {
		t.Errorf("nil matcher should return false")
	}
}

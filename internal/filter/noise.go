package filter

import (
	"strings"

	"github.com/bmatcuk/doublestar/v4"
	"github.com/krl76/GitCheckCommits/internal/store"
)

// Matcher evaluates file paths against enabled glob noise rules.
type Matcher struct {
	patterns []string
}

// NewMatcher builds a Matcher from the enabled rules in the given slice.
func NewMatcher(rules []store.NoiseRule) *Matcher {
	patterns := make([]string, 0, len(rules))
	for _, r := range rules {
		if !r.Enabled {
			continue
		}
		p := strings.TrimSpace(strings.ReplaceAll(r.Pattern, "\\", "/"))
		if p != "" {
			patterns = append(patterns, p)
		}
	}
	return &Matcher{patterns: patterns}
}

// IsNoisy reports whether filePath matches any enabled noise glob pattern.
func (m *Matcher) IsNoisy(filePath string) bool {
	if m == nil || len(m.patterns) == 0 {
		return false
	}
	normalized := strings.TrimPrefix(strings.ReplaceAll(filePath, "\\", "/"), "./")
	for _, pat := range m.patterns {
		matched, err := doublestar.Match(pat, normalized)
		if err == nil && matched {
			return true
		}
	}
	return false
}

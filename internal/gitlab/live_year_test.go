package gitlab

import (
	"context"
	"os"
	"testing"
	"time"
)

func TestLiveYear2026(t *testing.T) {
	tok := os.Getenv("GL_TOKEN_LIVE")
	if tok == "" {
		t.Skip("no token")
	}
	c := &Client{}
	start := time.Now()
	payload, err := c.FetchContributionsForYear(context.Background(), "https://gitlab.nanosemantics.ru", "shutov.k.s", tok, 2026)
	if err != nil {
		t.Fatalf("err: %v", err)
	}
	t.Logf("elapsed %s total=%d days=%d", time.Since(start), payload.Total, len(payload.Activity))
	for _, d := range payload.Activity {
		if d.Commits >= 100 {
			t.Logf("spike %s %d", d.DayBucket, d.Commits)
		}
	}
}

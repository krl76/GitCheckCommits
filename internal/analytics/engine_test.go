package analytics

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/krl76/GitCheckCommits/internal/gitlog"
	"github.com/krl76/GitCheckCommits/internal/store"
)

func seedAnalyticsFixture(t *testing.T) (*Engine, *store.Store, int64, int64) {
	t.Helper()
	ctx := context.Background()
	st, err := store.Open("file:" + t.Name() + "?mode=memory&cache=shared")
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })

	r1, _ := st.CreateRepo(ctx, store.Repository{Name: "api", SourceType: "local", SourceLocation: "/api", CachePath: "/api", DefaultBranch: "main"})
	r2, _ := st.CreateRepo(ctx, store.Repository{Name: "web", SourceType: "local", SourceLocation: "/web", CachePath: "/web", DefaultBranch: "main"})

	w1 := time.Date(2026, 1, 5, 12, 0, 0, 0, time.UTC).Unix()
	w2 := time.Date(2026, 1, 19, 12, 0, 0, 0, time.UTC).Unix()

	_ = st.UpsertCommitsBatch(ctx, r1.ID, []gitlog.ParsedCommit{
		{
			SHA: "c1", AuthorName: "Alice", AuthorEmail: "alice@work.com", AuthoredAt: w1, Subject: "feat: api",
			ParentCount: 0, Files: []gitlog.ParsedFile{
				{Path: "internal/server/main.go", Extension: ".go", Additions: 100, Deletions: 10},
				{Path: "package-lock.json", Extension: ".json", Additions: 5000, Deletions: 0},
			},
		},
		{
			SHA: "c2", AuthorName: "Alice Personal", AuthorEmail: "alice@home.com", AuthoredAt: w2, Subject: "fix: api",
			ParentCount: 1, Files: []gitlog.ParsedFile{
				{Path: "internal/server/handler.go", Extension: ".go", Additions: 50, Deletions: 5},
			},
		},
		{
			SHA: "c3", AuthorName: "Bob", AuthorEmail: "bob@work.com", AuthoredAt: w2, Subject: "chore: lockfile only",
			ParentCount: 1, Files: []gitlog.ParsedFile{
				{Path: "package-lock.json", Extension: ".json", Additions: 200, Deletions: 100},
			},
		},
	})
	_ = st.ReplaceBranchCommits(ctx, r1.ID, "main", "c3", []string{"c1", "c2", "c3"})

	_ = st.UpsertCommitsBatch(ctx, r2.ID, []gitlog.ParsedCommit{
		{
			SHA: "w1", AuthorName: "Alice", AuthorEmail: "alice@work.com", AuthoredAt: w2, Subject: "feat: ui",
			ParentCount: 0, Files: []gitlog.ParsedFile{
				{Path: "src/App.tsx", Extension: ".tsx", Additions: 80, Deletions: 2},
			},
		},
	})
	_ = st.ReplaceBranchCommits(ctx, r2.ID, "main", "w1", []string{"w1"})

	// Merge Alice's two emails
	_, _ = st.SaveAliasGroup(ctx, store.AliasGroup{
		CanonicalName:  "Alice",
		CanonicalEmail: "alice@work.com",
		MemberEmails:   []string{"alice@work.com", "alice@home.com"},
	}, "manual")

	return NewEngine(st), st, r1.ID, r2.ID
}

func TestDashboardMultiRepoAliasesNoiseAndSharedMaxY(t *testing.T) {
	ctx := context.Background()
	eng, _, r1, r2 := seedAnalyticsFixture(t)

	resp, err := eng.GetDashboard(ctx, AnalyticsQuery{
		RepoIDs:            []int64{r1, r2},
		BranchMode:         "default",
		ExcludeMerges:      true,
		Metric:             "commits",
		Granularity:        "week",
		NoiseFilterEnabled: true,
	})
	if err != nil {
		t.Fatalf("GetDashboard failed: %v", err)
	}
	if len(resp.Contributors) != 2 {
		t.Fatalf("expected 2 contributors after alias merge, got %d", len(resp.Contributors))
	}
	alice := resp.Contributors[0]
	if alice.DisplayName != "Alice" || alice.Rank != 1 || alice.Commits != 3 {
		t.Fatalf("unexpected #1 contributor: %+v", alice)
	}
	// Noise filter excluded 5000 additions from package-lock.json: 100 + 50 + 80 = 230
	if alice.Additions != 230 || alice.Deletions != 17 {
		t.Fatalf("expected filtered additions=230 deletions=17, got +%d -%d", alice.Additions, alice.Deletions)
	}
	if len(alice.RepoBreakdown) != 2 {
		t.Fatalf("expected 2 repos in breakdown, got %+v", alice.RepoBreakdown)
	}
	// Week gap between Jan 5 and Jan 19 must be zero-filled => 3 weekly buckets (Jan 4, Jan 11, Jan 18)
	if len(resp.WindowBuckets) != 3 {
		t.Fatalf("expected 3 contiguous weekly buckets, got %d", len(resp.WindowBuckets))
	}
	if resp.SharedMaxY < 2 {
		t.Fatalf("expected SharedMaxY >= 2 (Alice had 2 commits in week 2), got %d", resp.SharedMaxY)
	}

	// Now enable HideNoiseOnlyCommits -> Bob's lockfile-only commit disappears
	resp2, err := eng.GetDashboard(ctx, AnalyticsQuery{
		RepoIDs:              []int64{r1, r2},
		BranchMode:           "default",
		ExcludeMerges:        true,
		Metric:               "commits",
		Granularity:          "week",
		NoiseFilterEnabled:   true,
		HideNoiseOnlyCommits: true,
	})
	if err != nil || len(resp2.Contributors) != 1 {
		t.Fatalf("expected Bob hidden with HideNoiseOnlyCommits, got %d err=%v", len(resp2.Contributors), err)
	}
}

func TestDashboardMetricsDateWindowAndSearchAuthor(t *testing.T) {
	ctx := context.Background()
	eng, _, r1, r2 := seedAnalyticsFixture(t)

	// Metric: "additions" with NoiseFilterEnabled=false so Bob has 200 additions vs Alice's 5230
	respAdd, err := eng.GetDashboard(ctx, AnalyticsQuery{
		RepoIDs:            []int64{r1, r2},
		BranchMode:         "default",
		ExcludeMerges:      true,
		Metric:             "additions",
		Granularity:        "week",
		NoiseFilterEnabled: false,
	})
	if err != nil {
		t.Fatalf("GetDashboard additions failed: %v", err)
	}
	if len(respAdd.Contributors) != 2 {
		t.Fatalf("expected 2 contributors, got %d", len(respAdd.Contributors))
	}
	if respAdd.Contributors[0].DisplayName != "Alice" || respAdd.Contributors[0].Additions != 5230 {
		t.Fatalf("expected Alice first with 5230 additions, got %+v", respAdd.Contributors[0])
	}
	// Alice week 0 (Jan 4): 100+5000 = 5100, week 1: 0, week 2 (Jan 18): 50+80 = 130
	if len(respAdd.Contributors[0].Series) != 3 ||
		respAdd.Contributors[0].Series[0] != 5100 ||
		respAdd.Contributors[0].Series[1] != 0 ||
		respAdd.Contributors[0].Series[2] != 130 {
		t.Fatalf("unexpected additions series for Alice: %+v", respAdd.Contributors[0].Series)
	}
	if respAdd.SharedMaxY != 5100 {
		t.Fatalf("expected SharedMaxY=5100 for additions, got %d", respAdd.SharedMaxY)
	}

	// Metric: "deletions" with NoiseFilterEnabled=false -> Bob has 100 deletions vs Alice's 17, so Bob ranks #1
	respDel, err := eng.GetDashboard(ctx, AnalyticsQuery{
		RepoIDs:            []int64{r1, r2},
		BranchMode:         "default",
		ExcludeMerges:      true,
		Metric:             "deletions",
		Granularity:        "week",
		NoiseFilterEnabled: false,
	})
	if err != nil {
		t.Fatalf("GetDashboard deletions failed: %v", err)
	}
	if respDel.Contributors[0].DisplayName != "Bob" || respDel.Contributors[0].Rank != 1 || respDel.Contributors[0].Deletions != 100 {
		t.Fatalf("expected Bob #1 with 100 deletions, got %+v", respDel.Contributors[0])
	}
	if len(respDel.Contributors[0].Series) != 3 ||
		respDel.Contributors[0].Series[0] != 0 ||
		respDel.Contributors[0].Series[1] != 0 ||
		respDel.Contributors[0].Series[2] != 100 {
		t.Fatalf("unexpected deletions series for Bob: %+v", respDel.Contributors[0].Series)
	}
	if respDel.SharedMaxY != 100 {
		t.Fatalf("expected SharedMaxY=100 for deletions, got %d", respDel.SharedMaxY)
	}

	// Date window slicing: slice to week 2 only (Jan 18..Jan 20)
	from := time.Date(2026, 1, 18, 0, 0, 0, 0, time.UTC).Unix()
	to := time.Date(2026, 1, 20, 0, 0, 0, 0, time.UTC).Unix()
	respWin, err := eng.GetDashboard(ctx, AnalyticsQuery{
		RepoIDs:            []int64{r1, r2},
		BranchMode:         "default",
		ExcludeMerges:      true,
		FromUnix:           &from,
		ToUnix:             &to,
		Metric:             "commits",
		Granularity:        "week",
		NoiseFilterEnabled: true,
	})
	if err != nil {
		t.Fatalf("GetDashboard window failed: %v", err)
	}
	// FullTimeline must still span the full range (3 weekly buckets)
	if len(respWin.FullTimeline) != 3 {
		t.Fatalf("expected FullTimeline to span 3 weeks, got %d", len(respWin.FullTimeline))
	}
	// WindowBuckets reflects only the sliced window (1 weekly bucket: Jan 18)
	if len(respWin.WindowBuckets) != 1 {
		t.Fatalf("expected WindowBuckets to contain 1 week, got %d", len(respWin.WindowBuckets))
	}
	if respWin.TotalCommits != 3 || respWin.TotalAdditions != 130 {
		t.Fatalf("expected window totals commits=3 additions=130, got commits=%d additions=%d", respWin.TotalCommits, respWin.TotalAdditions)
	}
	if respWin.Contributors[0].DisplayName != "Alice" || respWin.Contributors[0].Commits != 2 || respWin.Contributors[0].Additions != 130 {
		t.Fatalf("expected Alice window totals commits=2 additions=130, got %+v", respWin.Contributors[0])
	}

	// SearchAuthor filtering
	respSearch, err := eng.GetDashboard(ctx, AnalyticsQuery{
		RepoIDs:            []int64{r1, r2},
		BranchMode:         "default",
		ExcludeMerges:      true,
		Metric:             "commits",
		Granularity:        "week",
		NoiseFilterEnabled: true,
		SearchAuthor:       "bob@work",
	})
	if err != nil {
		t.Fatalf("GetDashboard search failed: %v", err)
	}
	if len(respSearch.Contributors) != 1 || respSearch.Contributors[0].DisplayName != "Bob" {
		t.Fatalf("expected only Bob when searching 'bob@work', got %+v", respSearch.Contributors)
	}
}

func TestDashboardAndDetailNonNilEmptySlicesJSON(t *testing.T) {
	ctx := context.Background()
	eng, _, r1, _ := seedAnalyticsFixture(t)

	emptyDash, err := eng.GetDashboard(ctx, AnalyticsQuery{})
	if err != nil {
		t.Fatalf("empty GetDashboard failed: %v", err)
	}
	rawDash, err := json.Marshal(emptyDash)
	if err != nil {
		t.Fatalf("marshal emptyDash: %v", err)
	}
	if strings.Contains(string(rawDash), ":null") {
		t.Fatalf("expected no null slices in empty DashboardResponse JSON, got %s", string(rawDash))
	}

	emptyDetail, err := eng.GetContributorDetail(ctx, ContributorDetailQuery{
		AnalyticsQuery: AnalyticsQuery{RepoIDs: []int64{r1}},
		AuthorKey:      "email:nobody@example.com",
	})
	if err != nil {
		t.Fatalf("empty GetContributorDetail failed: %v", err)
	}
	rawDetail, err := json.Marshal(emptyDetail)
	if err != nil {
		t.Fatalf("marshal emptyDetail: %v", err)
	}
	if strings.Contains(string(rawDetail), ":null") {
		t.Fatalf("expected no null slices in empty ContributorDetailResponse JSON, got %s", string(rawDetail))
	}
}

func TestContributorDrillDown(t *testing.T) {
	ctx := context.Background()
	eng, _, r1, r2 := seedAnalyticsFixture(t)

	dash, _ := eng.GetDashboard(ctx, AnalyticsQuery{
		RepoIDs:            []int64{r1, r2},
		BranchMode:         "default",
		ExcludeMerges:      true,
		Metric:             "commits",
		Granularity:        "week",
		NoiseFilterEnabled: true,
	})
	aliceKey := dash.Contributors[0].Key

	detail, err := eng.GetContributorDetail(ctx, ContributorDetailQuery{
		AnalyticsQuery: AnalyticsQuery{
			RepoIDs:            []int64{r1, r2},
			BranchMode:         "default",
			ExcludeMerges:      true,
			Metric:             "commits",
			NoiseFilterEnabled: true,
		},
		AuthorKey: aliceKey,
	})
	if err != nil {
		t.Fatalf("GetContributorDetail failed: %v", err)
	}
	if len(detail.Commits) != 3 {
		t.Fatalf("expected 3 commits in drill-down, got %d", len(detail.Commits))
	}
	if len(detail.Languages) != 2 {
		t.Fatalf("expected 2 languages (Go + TypeScript), got %+v", detail.Languages)
	}
	if len(detail.TopDirectories) == 0 || detail.TopDirectories[0].Path != "internal/server" {
		t.Fatalf("expected top directory internal/server, got %+v", detail.TopDirectories)
	}
}

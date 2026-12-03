package store

import (
	"context"
	"testing"

	"github.com/krl76/GitCheckCommits/internal/gitlog"
)

func openTestStore(t *testing.T) *Store {
	t.Helper()
	st, err := Open("file:" + t.Name() + "?mode=memory&cache=shared")
	if err != nil {
		t.Fatalf("Open failed: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	return st
}

func TestStoreReposCommitsBranchesAndPrune(t *testing.T) {
	ctx := context.Background()
	st := openTestStore(t)

	// Default noise rules must be seeded automatically
	rules, err := st.ListNoiseRules(ctx)
	if err != nil || len(rules) < 10 {
		t.Fatalf("expected default noise presets seeded, got len=%d err=%v", len(rules), err)
	}

	repo, err := st.CreateRepo(ctx, Repository{
		Name:           "demo",
		SourceType:     "local",
		SourceLocation: "/tmp/demo",
		CachePath:      "/tmp/demo",
		DefaultBranch:  "main",
	})
	if err != nil || repo.ID == 0 {
		t.Fatalf("CreateRepo failed: %v", err)
	}

	commits := []gitlog.ParsedCommit{
		{
			SHA: "aaa111", AuthorName: "Alice", AuthorEmail: "Alice@Example.com",
			AuthoredAt: 1700000000, Subject: "init", ParentCount: 0, IsMerge: false,
			Files: []gitlog.ParsedFile{{Path: "main.go", Extension: ".go", Additions: 10, Deletions: 0}},
		},
		{
			SHA: "bbb222", AuthorName: "Bob", AuthorEmail: "bob@example.com",
			AuthoredAt: 1700086400, Subject: "merge", ParentCount: 2, IsMerge: true,
			Files: []gitlog.ParsedFile{{Path: "package-lock.json", Extension: ".json", Additions: 500, Deletions: 0}},
		},
	}
	if err := st.UpsertCommitsBatch(ctx, repo.ID, commits); err != nil {
		t.Fatalf("UpsertCommitsBatch failed: %v", err)
	}
	if err := st.ReplaceBranchCommits(ctx, repo.ID, "main", "bbb222", []string{"aaa111", "bbb222"}); err != nil {
		t.Fatalf("ReplaceBranchCommits failed: %v", err)
	}

	// Exclude merges => only aaa111
	rows, err := st.QueryCommitsWithFiles(ctx, []int64{repo.ID}, "default", "", true, nil, nil)
	if err != nil || len(rows) != 1 || rows[0].SHA != "aaa111" {
		t.Fatalf("expected 1 non-merge commit, got %+v err=%v", rows, err)
	}
	if len(rows[0].Files) != 1 || rows[0].Files[0].Additions != 10 {
		t.Fatalf("expected commit files attached, got %+v", rows[0].Files)
	}

	// Prune orphan after branch rewrite dropping bbb222
	if err := st.ReplaceBranchCommits(ctx, repo.ID, "main", "aaa111", []string{"aaa111"}); err != nil {
		t.Fatalf("ReplaceBranchCommits rewrite failed: %v", err)
	}
	if err := st.PruneOrphanCommits(ctx, repo.ID); err != nil {
		t.Fatalf("PruneOrphanCommits failed: %v", err)
	}
	allRows, err := st.QueryCommitsWithFiles(ctx, []int64{repo.ID}, "all", "", false, nil, nil)
	if err != nil || len(allRows) != 1 {
		t.Fatalf("expected orphan bbb222 pruned, got %d commits", len(allRows))
	}
}

func TestStoreWorkspacesAndAliases(t *testing.T) {
	ctx := context.Background()
	st := openTestStore(t)

	r1, _ := st.CreateRepo(ctx, Repository{Name: "r1", SourceType: "local", SourceLocation: "/r1", CachePath: "/r1", DefaultBranch: "main"})
	r2, _ := st.CreateRepo(ctx, Repository{Name: "r2", SourceType: "local", SourceLocation: "/r2", CachePath: "/r2", DefaultBranch: "main"})

	ws, err := st.SaveWorkspace(ctx, Workspace{Name: "Backend", RepoIDs: []int64{r1.ID, r2.ID}})
	if err != nil || len(ws.RepoIDs) != 2 {
		t.Fatalf("SaveWorkspace failed: %+v err=%v", ws, err)
	}
	list, err := st.ListWorkspaces(ctx)
	if err != nil || len(list) != 1 || list[0].Name != "Backend" {
		t.Fatalf("ListWorkspaces failed: %+v err=%v", list, err)
	}

	grp, err := st.SaveAliasGroup(ctx, AliasGroup{
		CanonicalName:  "Alice Dev",
		CanonicalEmail: "alice@company.com",
		MemberEmails:   []string{"alice@company.com", "alice@gmail.com"},
	}, "manual")
	if err != nil || grp.ID == 0 {
		t.Fatalf("SaveAliasGroup failed: %v", err)
	}
	groups, err := st.ListAliasGroups(ctx)
	if err != nil || len(groups) != 1 || len(groups[0].MemberEmails) != 2 {
		t.Fatalf("ListAliasGroups mismatch: %+v err=%v", groups, err)
	}
}

func TestStoreSpecificBranchQueryAppendDeleteAndSettings(t *testing.T) {
	ctx := context.Background()
	st := openTestStore(t)

	r1, err := st.CreateRepo(ctx, Repository{
		Name:           "r1",
		SourceType:     "local",
		SourceLocation: "/tmp/r1",
		CachePath:      "/tmp/r1",
		DefaultBranch:  "main",
	})
	if err != nil {
		t.Fatalf("CreateRepo r1 failed: %v", err)
	}
	r2, err := st.CreateRepo(ctx, Repository{
		Name:           "r2",
		SourceType:     "local",
		SourceLocation: "/tmp/r2",
		CachePath:      "/tmp/r2",
		DefaultBranch:  "main",
	})
	if err != nil {
		t.Fatalf("CreateRepo r2 failed: %v", err)
	}

	err = st.UpsertCommitsBatch(ctx, r1.ID, []gitlog.ParsedCommit{
		{SHA: "c1", AuthorName: "Alice", AuthorEmail: "alice@example.com", AuthoredAt: 1000, Subject: "main commit"},
		{SHA: "c2", AuthorName: "Alice", AuthorEmail: "alice@example.com", AuthoredAt: 2000, Subject: "feat early"},
		{SHA: "c3", AuthorName: "Alice", AuthorEmail: "alice@example.com", AuthoredAt: 3000, Subject: "feat mid"},
		{SHA: "c4", AuthorName: "Alice", AuthorEmail: "alice@example.com", AuthoredAt: 4000, Subject: "feat late"},
	})
	if err != nil {
		t.Fatalf("UpsertCommitsBatch r1 failed: %v", err)
	}
	err = st.UpsertCommitsBatch(ctx, r2.ID, []gitlog.ParsedCommit{
		{SHA: "d1", AuthorName: "Bob", AuthorEmail: "bob@example.com", AuthoredAt: 2500, Subject: "r2 feat"},
	})
	if err != nil {
		t.Fatalf("UpsertCommitsBatch r2 failed: %v", err)
	}

	if err := st.ReplaceBranchCommits(ctx, r1.ID, "main", "c1", []string{"c1"}); err != nil {
		t.Fatalf("ReplaceBranchCommits main failed: %v", err)
	}
	if err := st.ReplaceBranchCommits(ctx, r1.ID, "feature/x", "c2", []string{"c2"}); err != nil {
		t.Fatalf("ReplaceBranchCommits feature/x failed: %v", err)
	}
	if err := st.AppendBranchCommits(ctx, r1.ID, "feature/x", "c4", []string{"c3", "c4"}); err != nil {
		t.Fatalf("AppendBranchCommits feature/x failed: %v", err)
	}
	if err := st.ReplaceBranchCommits(ctx, r2.ID, "feature/x", "d1", []string{"d1"}); err != nil {
		t.Fatalf("ReplaceBranchCommits r2 feature/x failed: %v", err)
	}

	tips, err := st.GetBranchTips(ctx, r1.ID)
	if err != nil {
		t.Fatalf("GetBranchTips failed: %v", err)
	}
	if tips["feature/x"] != "c4" || tips["main"] != "c1" {
		t.Fatalf("unexpected branch tips: %+v", tips)
	}

	// Query specific branch across multiple repos with fromUnix/toUnix bounds to verify SQL parameter order:
	// ? (branchName) comes before IN (?, ?) (repoIDs) and >= ? / <= ? (fromUnix/toUnix).
	from := int64(2000)
	to := int64(3000)
	rows, err := st.QueryCommitsWithFiles(ctx, []int64{r1.ID, r2.ID}, "specific", "feature/x", false, &from, &to)
	if err != nil {
		t.Fatalf("QueryCommitsWithFiles specific failed: %v", err)
	}
	if len(rows) != 3 {
		t.Fatalf("expected 3 commits (c2, d1, c3), got %d: %+v", len(rows), rows)
	}
	if rows[0].SHA != "c2" || rows[1].SHA != "d1" || rows[2].SHA != "c3" {
		t.Fatalf("unexpected commit order or selection: %+v", rows)
	}

	// DeleteMissingBranches removes branches not in active map
	if err := st.DeleteMissingBranches(ctx, r1.ID, map[string]bool{"main": true}); err != nil {
		t.Fatalf("DeleteMissingBranches failed: %v", err)
	}
	tipsAfterDelete, err := st.GetBranchTips(ctx, r1.ID)
	if err != nil {
		t.Fatalf("GetBranchTips after delete failed: %v", err)
	}
	if len(tipsAfterDelete) != 1 || tipsAfterDelete["main"] != "c1" {
		t.Fatalf("expected only main branch remaining, got %+v", tipsAfterDelete)
	}
	rowsAfterDelete, err := st.QueryCommitsWithFiles(ctx, []int64{r1.ID}, "specific", "feature/x", false, nil, nil)
	if err != nil {
		t.Fatalf("QueryCommitsWithFiles after DeleteMissingBranches failed: %v", err)
	}
	if len(rowsAfterDelete) != 0 {
		t.Fatalf("expected feature/x branch commits deleted, got %+v", rowsAfterDelete)
	}

	// GetSetting / SetSetting (seeded defaults, missing key, and update)
	theme, err := st.GetSetting(ctx, "theme")
	if err != nil || theme != "dark" {
		t.Fatalf("expected seeded theme=dark, got %q err=%v", theme, err)
	}
	missing, err := st.GetSetting(ctx, "nonexistent_key")
	if err != nil || missing != "" {
		t.Fatalf("expected empty string and nil err for missing setting, got %q err=%v", missing, err)
	}
	if err := st.SetSetting(ctx, "theme", "light"); err != nil {
		t.Fatalf("SetSetting failed: %v", err)
	}
	updated, err := st.GetSetting(ctx, "theme")
	if err != nil || updated != "light" {
		t.Fatalf("expected updated theme=light, got %q err=%v", updated, err)
	}
}

func TestStoreSaveAliasGroupRejectsEmptyAndPrunesOrphans(t *testing.T) {
	ctx := context.Background()
	st := openTestStore(t)

	if _, err := st.SaveAliasGroup(ctx, AliasGroup{
		CanonicalName:  "Empty",
		CanonicalEmail: "empty@example.com",
		MemberEmails:   []string{"", "  "},
	}, "manual"); err == nil {
		t.Fatal("expected error when creating alias group with no valid member emails")
	}

	g1, err := st.SaveAliasGroup(ctx, AliasGroup{
		CanonicalName:  "First",
		CanonicalEmail: "a@example.com",
		MemberEmails:   []string{"a@example.com", "b@example.com"},
	}, "manual")
	if err != nil || g1.ID == 0 {
		t.Fatalf("SaveAliasGroup g1 failed: %v", err)
	}

	// Overlapping save steals all members of g1; g1 must be pruned instead of left as an empty group.
	g2, err := st.SaveAliasGroup(ctx, AliasGroup{
		CanonicalName:  "Second",
		CanonicalEmail: "a@example.com",
		MemberEmails:   []string{"a@example.com", "b@example.com"},
	}, "mailmap")
	if err != nil || g2.ID == 0 {
		t.Fatalf("SaveAliasGroup g2 failed: %v", err)
	}

	groups, err := st.ListAliasGroups(ctx)
	if err != nil {
		t.Fatalf("ListAliasGroups failed: %v", err)
	}
	if len(groups) != 1 || groups[0].ID != g2.ID || len(groups[0].MemberEmails) != 2 {
		t.Fatalf("expected only g2 with 2 members, got %+v", groups)
	}
}

func TestStoreResolvesAndRepairsEmailCanonicalNames(t *testing.T) {
	ctx := context.Background()
	st := openTestStore(t)

	r, err := st.CreateRepo(ctx, Repository{
		Name: "demo", SourceType: "local", SourceLocation: "/demo", CachePath: "/demo", DefaultBranch: "main",
	})
	if err != nil {
		t.Fatalf("CreateRepo: %v", err)
	}
	err = st.UpsertCommitsBatch(ctx, r.ID, []gitlog.ParsedCommit{
		{SHA: "c1", AuthorName: "krl76", AuthorEmail: "99721154+krl76@users.noreply.github.com", AuthoredAt: 1700000100, Subject: "a"},
		{SHA: "c2", AuthorName: "seaG7", AuthorEmail: "neyro.yt@gmail.com", AuthoredAt: 1700000200, Subject: "b"},
	})
	if err != nil {
		t.Fatalf("UpsertCommitsBatch: %v", err)
	}

	// Saving a group with an email as CanonicalName should automatically pick the real nickname from commits.
	saved, err := st.SaveAliasGroup(ctx, AliasGroup{
		CanonicalName:  "neyro.yt@gmail.com",
		CanonicalEmail: "neyro.yt@gmail.com",
		MemberEmails:   []string{"neyro.yt@gmail.com", "141856380+seag7@users.noreply.github.com"},
	}, "manual")
	if err != nil {
		t.Fatalf("SaveAliasGroup: %v", err)
	}
	if saved.CanonicalName != "seaG7" {
		t.Fatalf("expected CanonicalName resolved to seaG7, got %q", saved.CanonicalName)
	}

	// Simulate legacy DB row where canonical_name was stored as an email, then run repairEmailCanonicalNames.
	res, err := st.db.ExecContext(ctx, `INSERT INTO alias_groups(canonical_name, canonical_email, avatar_color) VALUES (?, ?, '')`,
		"99721154+krl76@users.noreply.github.com", "99721154+krl76@users.noreply.github.com")
	if err != nil {
		t.Fatalf("insert legacy group: %v", err)
	}
	gid, _ := res.LastInsertId()
	_, _ = st.db.ExecContext(ctx, `INSERT INTO alias_members(group_id, match_email_norm, source) VALUES (?, ?, 'manual')`,
		gid, "99721154+krl76@users.noreply.github.com")

	if err := st.repairEmailCanonicalNames(ctx); err != nil {
		t.Fatalf("repairEmailCanonicalNames: %v", err)
	}

	groups, err := st.ListAliasGroups(ctx)
	if err != nil {
		t.Fatalf("ListAliasGroups: %v", err)
	}
	found := false
	for _, g := range groups {
		if g.ID == gid {
			found = true
			if g.CanonicalName != "krl76" {
				t.Fatalf("expected legacy group repaired to krl76, got %q", g.CanonicalName)
			}
		}
	}
	if !found {
		t.Fatalf("legacy group %d not found", gid)
	}
}

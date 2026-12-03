package repo

import (
	"context"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/krl76/GitCheckCommits/internal/gitexec"
	"github.com/krl76/GitCheckCommits/internal/keyring"
	"github.com/krl76/GitCheckCommits/internal/store"
)

func setupTestEnv(t *testing.T) (*Manager, *store.Store, *gitexec.Runner) {
	t.Helper()
	st, err := store.Open("file:" + t.Name() + "?mode=memory&cache=shared")
	if err != nil {
		t.Fatalf("Open store: %v", err)
	}
	t.Cleanup(func() { _ = st.Close() })
	runner := gitexec.NewRunner("")
	tokens := keyring.NewMemoryStore()
	mgr := NewManager(st, runner, tokens, t.TempDir(), nil)
	return mgr, st, runner
}

func TestLocalRepoSyncIncrementalAndForcePush(t *testing.T) {
	ctx := context.Background()
	mgr, st, runner := setupTestEnv(t)

	workDir := t.TempDir()
	mustGit := func(args ...string) {
		t.Helper()
		if _, err := runner.Run(ctx, workDir, "", args...); err != nil {
			t.Fatalf("git %v: %v", args, err)
		}
	}
	mustGit("init", "-b", "main")
	mustGit("config", "user.name", "Alice")
	mustGit("config", "user.email", "alice@example.com")
	_ = os.WriteFile(filepath.Join(workDir, "a.go"), []byte("package a\n"), 0o644)
	mustGit("add", ".")
	mustGit("commit", "--date=2025-01-01T00:00:00Z", "-m", "c1")

	r, err := mgr.AddLocal(ctx, workDir, "local-demo")
	if err != nil {
		t.Fatalf("AddLocal failed: %v", err)
	}
	if err := mgr.Sync(ctx, r.ID); err != nil {
		t.Fatalf("Sync #1 failed: %v", err)
	}
	commits, err := st.QueryCommitsWithFiles(ctx, []int64{r.ID}, "default", "", true, nil, nil)
	if err != nil || len(commits) != 1 {
		t.Fatalf("expected 1 commit, got %d err=%v", len(commits), err)
	}

	// Add second commit -> incremental sync
	_ = os.WriteFile(filepath.Join(workDir, "b.go"), []byte("package a\nvar x = 1\n"), 0o644)
	mustGit("add", ".")
	mustGit("commit", "--date=2025-01-02T00:00:00Z", "-m", "c2")
	if err := mgr.Sync(ctx, r.ID); err != nil {
		t.Fatalf("Sync #2 failed: %v", err)
	}
	commits, err = st.QueryCommitsWithFiles(ctx, []int64{r.ID}, "default", "", true, nil, nil)
	if err != nil || len(commits) != 2 {
		t.Fatalf("expected 2 commits after incremental sync, got %d", len(commits))
	}

	// Simulate force-push rewrite (reset hard HEAD~1 + new commit)
	mustGit("reset", "--hard", "HEAD~1")
	_ = os.WriteFile(filepath.Join(workDir, "c.go"), []byte("package a\nvar y = 2\n"), 0o644)
	mustGit("add", ".")
	mustGit("commit", "--date=2025-01-03T00:00:00Z", "-m", "c2-rewritten")
	if err := mgr.Sync(ctx, r.ID); err != nil {
		t.Fatalf("Sync #3 after rewrite failed: %v", err)
	}
	commits, err = st.QueryCommitsWithFiles(ctx, []int64{r.ID}, "default", "", true, nil, nil)
	if err != nil || len(commits) != 2 {
		t.Fatalf("expected 2 commits after rewrite, got %d", len(commits))
	}
	if commits[1].Subject != "c2-rewritten" {
		t.Fatalf("expected rewritten commit subject, got %q", commits[1].Subject)
	}
}

func TestRemoteBareCloneAndRemoveCleansCache(t *testing.T) {
	ctx := context.Background()
	mgr, st, runner := setupTestEnv(t)

	// Create a local repo that serves as a "remote" URL via file path
	originDir := t.TempDir()
	mustGit := func(args ...string) {
		t.Helper()
		if _, err := runner.Run(ctx, originDir, "", args...); err != nil {
			t.Fatalf("git %v: %v", args, err)
		}
	}
	mustGit("init", "-b", "main")
	mustGit("config", "user.name", "Bob")
	mustGit("config", "user.email", "bob@example.com")
	_ = os.WriteFile(filepath.Join(originDir, "hello.txt"), []byte("hi\n"), 0o644)
	mustGit("add", ".")
	mustGit("commit", "-m", "remote init")

	r, err := mgr.AddRemote(ctx, originDir, "remote-demo", "")
	if err != nil {
		t.Fatalf("AddRemote failed: %v", err)
	}
	if err := mgr.Sync(ctx, r.ID); err != nil {
		t.Fatalf("Sync remote failed: %v", err)
	}
	commits, _ := st.QueryCommitsWithFiles(ctx, []int64{r.ID}, "default", "", true, nil, nil)
	if len(commits) != 1 {
		t.Fatalf("expected 1 commit in bare clone, got %d", len(commits))
	}

	// Add second commit to originDir and verify bare fetch picks it up!
	_ = os.WriteFile(filepath.Join(originDir, "hello2.txt"), []byte("hi2\n"), 0o644)
	mustGit("add", ".")
	mustGit("commit", "-m", "remote second")
	if err := mgr.Sync(ctx, r.ID); err != nil {
		t.Fatalf("Sync #2 remote failed: %v", err)
	}
	commits, _ = st.QueryCommitsWithFiles(ctx, []int64{r.ID}, "default", "", true, nil, nil)
	if len(commits) != 2 {
		t.Fatalf("expected 2 commits after bare fetch, got %d", len(commits))
	}

	if err := mgr.Remove(ctx, r.ID); err != nil {
		t.Fatalf("Remove failed: %v", err)
	}
	if _, err := os.Stat(r.CachePath); !os.IsNotExist(err) {
		t.Fatalf("expected bare cache %s to be deleted", r.CachePath)
	}
	// Original originDir must still exist untouched
	if _, err := os.Stat(originDir); err != nil {
		t.Fatalf("originDir should never be removed: %v", err)
	}
}

func TestDetachedHEADAndEmptyRepoSync(t *testing.T) {
	ctx := context.Background()
	mgr, st, runner := setupTestEnv(t)

	// Case 1: Empty repository (no commits yet) syncs cleanly with 0 commits.
	emptyDir := t.TempDir()
	if _, err := runner.Run(ctx, emptyDir, "", "init", "-b", "main"); err != nil {
		t.Fatalf("git init empty: %v", err)
	}
	emptyRepo, err := mgr.AddLocal(ctx, emptyDir, "empty-demo")
	if err != nil {
		t.Fatalf("AddLocal empty failed: %v", err)
	}
	if err := mgr.Sync(ctx, emptyRepo.ID); err != nil {
		t.Fatalf("Sync empty repo failed: %v", err)
	}
	commits, err := st.QueryCommitsWithFiles(ctx, []int64{emptyRepo.ID}, "default", "", true, nil, nil)
	if err != nil || len(commits) != 0 {
		t.Fatalf("expected 0 commits for empty repo, got %d err=%v", len(commits), err)
	}

	// Case 2: Detached HEAD with no remaining local branches.
	detachedDir := t.TempDir()
	mustGit := func(args ...string) {
		t.Helper()
		if _, err := runner.Run(ctx, detachedDir, "", args...); err != nil {
			t.Fatalf("git %v: %v", args, err)
		}
	}
	mustGit("init", "-b", "main")
	mustGit("config", "user.name", "Carol")
	mustGit("config", "user.email", "carol@example.com")
	_ = os.WriteFile(filepath.Join(detachedDir, "main.go"), []byte("package main\n"), 0o644)
	mustGit("add", ".")
	mustGit("commit", "-m", "detached commit")
	mustGit("checkout", "--detach", "HEAD")
	mustGit("branch", "-D", "main")

	detachedRepo, err := mgr.AddLocal(ctx, detachedDir, "detached-demo")
	if err != nil {
		t.Fatalf("AddLocal detached failed: %v", err)
	}
	if err := mgr.Sync(ctx, detachedRepo.ID); err != nil {
		t.Fatalf("Sync detached repo failed: %v", err)
	}
	updated, err := st.GetRepo(ctx, detachedRepo.ID)
	if err != nil {
		t.Fatalf("GetRepo failed: %v", err)
	}
	if !strings.HasPrefix(updated.DefaultBranch, "HEAD (") {
		t.Fatalf("expected DefaultBranch to start with 'HEAD (', got %q", updated.DefaultBranch)
	}
	commits, err = st.QueryCommitsWithFiles(ctx, []int64{detachedRepo.ID}, "default", "", true, nil, nil)
	if err != nil || len(commits) != 1 || commits[0].Subject != "detached commit" {
		t.Fatalf("expected 1 detached commit, got %+v err=%v", commits, err)
	}
}

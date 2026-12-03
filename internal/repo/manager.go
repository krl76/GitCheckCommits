package repo

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/krl76/GitCheckCommits/internal/gitexec"
	"github.com/krl76/GitCheckCommits/internal/gitlog"
	"github.com/krl76/GitCheckCommits/internal/keyring"
	"github.com/krl76/GitCheckCommits/internal/store"
)

// SyncProgress reports incremental synchronization status for a repository.
type SyncProgress struct {
	RepoID           int64  `json:"repoId"`
	Stage            string `json:"stage"` // "cloning"|"fetching"|"indexing"|"done"|"error"|"cancelled"
	ProcessedCommits int    `json:"processedCommits"`
	Message          string `json:"message"`
}

// syncHandle tracks an active sync's cancellation function and completion signal.
type syncHandle struct {
	cancel context.CancelFunc
	done   chan struct{}
}

// Manager coordinates adding, removing, and incrementally syncing local and remote repositories.
type Manager struct {
	store      *store.Store
	runner     *gitexec.Runner
	tokens     keyring.TokenStore
	cacheRoot  string
	onProgress func(SyncProgress)

	mu      sync.Mutex
	cancels map[int64]*syncHandle
}

// NewManager creates a repository Manager backed by st, runner, tokens, and cacheRoot.
func NewManager(st *store.Store, runner *gitexec.Runner, tokens keyring.TokenStore, cacheRoot string, onProgress func(SyncProgress)) *Manager {
	return &Manager{
		store:      st,
		runner:     runner,
		tokens:     tokens,
		cacheRoot:  cacheRoot,
		onProgress: onProgress,
		cancels:    make(map[int64]*syncHandle),
	}
}

func (m *Manager) emit(p SyncProgress) {
	if m.onProgress != nil {
		m.onProgress(p)
	}
}

// AddLocal validates and registers a local git working tree in read-only mode.
func (m *Manager) AddLocal(ctx context.Context, path string, name string) (store.Repository, error) {
	trimmed := strings.TrimSpace(path)
	if trimmed == "" {
		return store.Repository{}, errors.New("repository path is required")
	}
	abs, err := filepath.Abs(trimmed)
	if err != nil {
		return store.Repository{}, err
	}
	if _, err := m.runner.Run(ctx, abs, "", "rev-parse", "--git-dir"); err != nil {
		return store.Repository{}, fmt.Errorf("not a valid git repository: %w", err)
	}
	if strings.TrimSpace(name) == "" {
		name = filepath.Base(abs)
	}
	defBranch := m.detectDefaultBranch(ctx, abs)
	ownerName, ownerAvatar := m.detectRepoOwner(ctx, "local", abs, abs)
	return m.store.CreateRepo(ctx, store.Repository{
		Name:           name,
		SourceType:     "local",
		SourceLocation: abs,
		CachePath:      abs,
		DefaultBranch:  defBranch,
		OwnerName:      ownerName,
		OwnerAvatarURL: ownerAvatar,
	})
}

// AddRemote registers a remote git repository URL and optionally stores its access token in the OS keyring.
func (m *Manager) AddRemote(ctx context.Context, rawURL string, name string, token string) (store.Repository, error) {
	sanitized := gitexec.SanitizeURL(rawURL)
	if sanitized == "" {
		return store.Repository{}, errors.New("repository URL is required")
	}
	if strings.TrimSpace(name) == "" {
		name = deriveNameFromURL(sanitized)
	}
	if err := os.MkdirAll(m.cacheRoot, 0o755); err != nil {
		return store.Repository{}, err
	}
	sum := sha256.Sum256([]byte(sanitized))
	cachePath := filepath.Join(m.cacheRoot, hex.EncodeToString(sum[:8])+".git")
	ownerName, ownerAvatar := ParseRepoOwner(sanitized)

	repo, err := m.store.CreateRepo(ctx, store.Repository{
		Name:           name,
		SourceType:     "remote",
		SourceLocation: sanitized,
		CachePath:      cachePath,
		OwnerName:      ownerName,
		OwnerAvatarURL: ownerAvatar,
		HasToken:       token != "",
	})
	if err != nil {
		return store.Repository{}, err
	}
	if token != "" {
		if err := m.tokens.Set(repo.ID, token); err != nil {
			_ = m.store.DeleteRepo(ctx, repo.ID)
			return store.Repository{}, fmt.Errorf("failed to store token in OS keyring: %w", err)
		}
	}
	return repo, nil
}

// UpdateRemoteToken sets or clears the stored PAT for a remote repository.
func (m *Manager) UpdateRemoteToken(ctx context.Context, repoID int64, token string) error {
	hasTok := token != ""
	if hasTok {
		if err := m.tokens.Set(repoID, token); err != nil {
			return err
		}
	} else {
		_ = m.tokens.Delete(repoID)
	}
	return m.store.UpdateRepoSyncState(ctx, repoID, "", nil, "", &hasTok)
}

// Remove cancels any active sync, deletes the repository metadata and token, and removes remote bare caches.
func (m *Manager) Remove(ctx context.Context, repoID int64) error {
	r, err := m.store.GetRepo(ctx, repoID)
	if err != nil {
		return err
	}
	if err := m.store.DeleteRepo(ctx, repoID); err != nil {
		return err
	}
	// Wait for any in-flight sync (and its git child process) to exit before deleting the cache directory.
	m.cancelAndWait(repoID)
	_ = m.tokens.Delete(repoID)
	// Strictly delete bare cache ONLY for remote repositories inside cacheRoot; never touch user's local folders.
	if r.SourceType == "remote" && r.CachePath != "" && isUnderDir(m.cacheRoot, r.CachePath) {
		_ = os.RemoveAll(r.CachePath)
	}
	return nil
}

// Cancel aborts an in-flight Sync for repoID if one is running.
func (m *Manager) Cancel(repoID int64) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if h, ok := m.cancels[repoID]; ok {
		h.cancel()
	}
}

func (m *Manager) cancelAndWait(repoID int64) {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.cancelAndWaitLocked(repoID)
}

func (m *Manager) cancelAndWaitLocked(repoID int64) {
	for {
		prev, ok := m.cancels[repoID]
		if !ok {
			return
		}
		prev.cancel()
		done := prev.done
		m.mu.Unlock()
		<-done
		m.mu.Lock()
	}
}

// Sync clones/fetches remote updates (if remote) and incrementally indexes branch commits into SQLite.
func (m *Manager) Sync(parentCtx context.Context, repoID int64) error {
	ctx, cancel := context.WithCancel(parentCtx)
	handle := &syncHandle{
		cancel: cancel,
		done:   make(chan struct{}),
	}
	m.mu.Lock()
	m.cancelAndWaitLocked(repoID)
	m.cancels[repoID] = handle
	m.mu.Unlock()
	defer func() {
		m.mu.Lock()
		if m.cancels[repoID] == handle {
			delete(m.cancels, repoID)
		}
		m.mu.Unlock()
		cancel()
		close(handle.done)
	}()

	r, err := m.store.GetRepo(ctx, repoID)
	if err != nil {
		return err
	}

	var token string
	if r.SourceType == "remote" && r.HasToken {
		if t, err := m.tokens.Get(repoID); err == nil {
			token = t
		}
	}

	if r.SourceType == "remote" {
		headInfo, statErr := os.Stat(filepath.Join(r.CachePath, "HEAD"))
		if statErr != nil || headInfo.IsDir() {
			if isUnderDir(m.cacheRoot, r.CachePath) {
				_ = os.RemoveAll(r.CachePath)
			}
			m.emit(SyncProgress{RepoID: repoID, Stage: "cloning", Message: "Cloning bare repository..."})
			if _, err := m.runner.Run(ctx, "", token, "clone", "--bare", "--", r.SourceLocation, r.CachePath); err != nil {
				if isUnderDir(m.cacheRoot, r.CachePath) {
					_ = os.RemoveAll(r.CachePath)
				}
				return m.failSync(parentCtx, repoID, ctx, err)
			}
		} else {
			m.emit(SyncProgress{RepoID: repoID, Stage: "fetching", Message: "Fetching updates..."})
			if _, err := m.runner.Run(ctx, r.CachePath, token, "fetch", "--prune", "--", "origin", "+refs/heads/*:refs/heads/*"); err != nil {
				return m.failSync(parentCtx, repoID, ctx, err)
			}
		}
	}

	m.emit(SyncProgress{RepoID: repoID, Stage: "indexing", Message: "Reading branches..."})
	branches, err := m.listBranches(ctx, r.CachePath)
	if err != nil {
		return m.failSync(parentCtx, repoID, ctx, err)
	}
	defBranch := m.detectDefaultBranch(ctx, r.CachePath)
	if defBranch == "" {
		for name := range branches {
			defBranch = name
			break
		}
	}

	storedTips, err := m.store.GetBranchTips(ctx, repoID)
	if err != nil {
		return m.failSync(parentCtx, repoID, ctx, err)
	}

	activeSet := make(map[string]bool, len(branches))
	totalIndexed := 0
	const batchSize = 500

	for branchName, newSHA := range branches {
		activeSet[branchName] = true
		oldSHA, hadTip := storedTips[branchName]
		if hadTip && oldSHA == newSHA {
			continue
		}

		isFastForward := false
		if hadTip && oldSHA != "" {
			if _, err := m.runner.Run(ctx, r.CachePath, "", "merge-base", "--is-ancestor", "--", oldSHA, newSHA); err == nil {
				isFastForward = true
			}
		}

		revRange := newSHA
		if isFastForward {
			revRange = oldSHA + ".." + newSHA
		}

		batch := make([]gitlog.ParsedCommit, 0, batchSize)
		flushBatch := func() error {
			if len(batch) == 0 {
				return nil
			}
			if err := m.store.UpsertCommitsBatch(ctx, repoID, batch); err != nil {
				return err
			}
			totalIndexed += len(batch)
			batch = batch[:0]
			m.emit(SyncProgress{
				RepoID:           repoID,
				Stage:            "indexing",
				ProcessedCommits: totalIndexed,
				Message:          fmt.Sprintf("Indexing %s (%d commits)...", branchName, totalIndexed),
			})
			return nil
		}

		err := gitlog.StreamRepoLog(ctx, m.runner, r.CachePath, revRange, func(c gitlog.ParsedCommit) error {
			batch = append(batch, c)
			if len(batch) >= batchSize {
				return flushBatch()
			}
			return nil
		})
		if err != nil {
			return m.failSync(parentCtx, repoID, ctx, err)
		}
		if err := flushBatch(); err != nil {
			return m.failSync(parentCtx, repoID, ctx, err)
		}

		// Update branch commit reachability
		revListOut, err := m.runner.Run(ctx, r.CachePath, "", "rev-list", revRange, "--")
		if err != nil {
			return m.failSync(parentCtx, repoID, ctx, err)
		}
		shas := strings.Fields(revListOut)
		if isFastForward {
			if err := m.store.AppendBranchCommits(ctx, repoID, branchName, newSHA, shas); err != nil {
				return m.failSync(parentCtx, repoID, ctx, err)
			}
		} else {
			if err := m.store.ReplaceBranchCommits(ctx, repoID, branchName, newSHA, shas); err != nil {
				return m.failSync(parentCtx, repoID, ctx, err)
			}
		}
	}

	if err := m.store.DeleteMissingBranches(ctx, repoID, activeSet); err != nil {
		return m.failSync(parentCtx, repoID, ctx, err)
	}
	if err := m.store.PruneOrphanCommits(ctx, repoID); err != nil {
		return m.failSync(parentCtx, repoID, ctx, err)
	}

	if ownerName, ownerAvatar := m.detectRepoOwner(ctx, r.SourceType, r.SourceLocation, r.CachePath); ownerName != "" && (ownerName != r.OwnerName || ownerAvatar != r.OwnerAvatarURL) {
		_ = m.store.UpdateRepoOwner(parentCtx, repoID, ownerName, ownerAvatar)
	}

	now := time.Now().Unix()
	if err := m.store.UpdateRepoSyncState(ctx, repoID, defBranch, &now, "", nil); err != nil {
		return err
	}
	m.emit(SyncProgress{RepoID: repoID, Stage: "done", ProcessedCommits: totalIndexed, Message: "Sync complete"})
	return nil
}

// ReadMailmap returns the contents of .mailmap at HEAD, or an empty string if absent.
func (m *Manager) ReadMailmap(ctx context.Context, repoID int64) (string, error) {
	r, err := m.store.GetRepo(ctx, repoID)
	if err != nil {
		return "", err
	}
	out, err := m.runner.Run(ctx, r.CachePath, "", "show", "HEAD:.mailmap")
	if err != nil {
		return "", nil
	}
	return out, nil
}

func (m *Manager) failSync(parentCtx context.Context, repoID int64, syncCtx context.Context, err error) error {
	stage := "error"
	if errors.Is(syncCtx.Err(), context.Canceled) {
		stage = "cancelled"
	}
	_ = m.store.UpdateRepoSyncState(parentCtx, repoID, "", nil, err.Error(), nil)
	m.emit(SyncProgress{RepoID: repoID, Stage: stage, Message: err.Error()})
	return err
}

func (m *Manager) listBranches(ctx context.Context, repoPath string) (map[string]string, error) {
	out, err := m.runner.Run(ctx, repoPath, "", "for-each-ref", "--format=%(refname:short)\t%(objectname)", "refs/heads")
	if err != nil {
		return nil, err
	}
	branches := make(map[string]string)
	for _, line := range strings.Split(strings.TrimSpace(out), "\n") {
		if line == "" {
			continue
		}
		parts := strings.SplitN(line, "\t", 2)
		if len(parts) == 2 {
			branches[parts[0]] = parts[1]
		}
	}
	// Handle detached HEAD when no branch matches or repo has only detached HEAD
	if len(branches) == 0 {
		if sha, err := m.runner.Run(ctx, repoPath, "", "rev-parse", "HEAD"); err == nil {
			s := strings.TrimSpace(sha)
			if len(s) >= 7 {
				branches["HEAD ("+s[:7]+")"] = s
			}
		}
	}
	return branches, nil
}

func (m *Manager) detectDefaultBranch(ctx context.Context, repoPath string) string {
	if out, err := m.runner.Run(ctx, repoPath, "", "symbolic-ref", "--short", "HEAD"); err == nil {
		if b := strings.TrimSpace(out); b != "" {
			return b
		}
	}
	for _, candidate := range []string{"main", "master"} {
		if _, err := m.runner.Run(ctx, repoPath, "", "rev-parse", "--verify", "refs/heads/"+candidate); err == nil {
			return candidate
		}
	}
	return ""
}

// BackfillMissingOwners inspects registered repos with empty OwnerName and fills owner metadata (read-only).
func (m *Manager) BackfillMissingOwners(ctx context.Context) {
	repos, err := m.store.ListRepos(ctx)
	if err != nil {
		return
	}
	for _, r := range repos {
		if r.OwnerName != "" {
			continue
		}
		if ownerName, ownerAvatar := m.detectRepoOwner(ctx, r.SourceType, r.SourceLocation, r.CachePath); ownerName != "" {
			_ = m.store.UpdateRepoOwner(ctx, r.ID, ownerName, ownerAvatar)
		}
	}
}

func (m *Manager) detectRepoOwner(ctx context.Context, sourceType, sourceLocation, cachePath string) (string, string) {
	if sourceType == "remote" {
		return ParseRepoOwner(sourceLocation)
	}
	out, err := m.runner.Run(ctx, cachePath, "", "remote", "get-url", "origin")
	if err != nil {
		return "", ""
	}
	return ParseRepoOwner(strings.TrimSpace(out))
}

// ParseRepoOwner extracts the organization/user owner and avatar URL from a Git remote URL.
func ParseRepoOwner(rawURL string) (owner string, avatarURL string) {
	s := strings.TrimSpace(rawURL)
	if s == "" {
		return "", ""
	}

	var host, pathPart string
	if strings.Contains(s, "://") {
		u, err := url.Parse(s)
		if err != nil || u.Host == "" {
			return "", ""
		}
		host = strings.ToLower(u.Hostname())
		pathPart = strings.Trim(u.Path, "/")
	} else if colon := strings.Index(s, ":"); colon != -1 && !strings.Contains(s[:colon], "/") && !strings.Contains(s[:colon], "\\") {
		// SCP-style SSH: git@github.com:owner/repo.git
		hostPart := s[:colon]
		if at := strings.LastIndex(hostPart, "@"); at != -1 {
			hostPart = hostPart[at+1:]
		}
		host = strings.ToLower(strings.TrimSpace(hostPart))
		pathPart = strings.Trim(s[colon+1:], "/")
	} else {
		return "", ""
	}

	pathPart = strings.TrimSuffix(pathPart, ".git")
	segments := strings.Split(pathPart, "/")
	if len(segments) < 2 {
		return "", ""
	}
	owner = strings.TrimSpace(segments[0])
	if owner == "" {
		return "", ""
	}
	if host == "github.com" {
		avatarURL = "https://github.com/" + url.PathEscape(owner) + ".png?size=64"
	}
	return owner, avatarURL
}

func deriveNameFromURL(u string) string {
	cleaned := strings.TrimSuffix(strings.TrimRight(u, "/"), ".git")
	if idx := strings.LastIndexAny(cleaned, "/:"); idx != -1 && idx < len(cleaned)-1 {
		return cleaned[idx+1:]
	}
	return cleaned
}

func isUnderDir(parent, child string) bool {
	rel, err := filepath.Rel(filepath.Clean(parent), filepath.Clean(child))
	if err != nil {
		return false
	}
	return rel != "." && rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

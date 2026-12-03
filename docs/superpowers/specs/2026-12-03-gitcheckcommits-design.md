# GitCheckCommits — Design Specification

**Date:** 2026-12-03
**Status:** Draft for review
**Repository:** `GitCheckCommits`

---

## 1. Overview & Goals

**GitCheckCommits** is a lightweight, cross-platform desktop application (Windows, macOS, Linux) that reproduces and extends GitHub's *Insights → Contributors* analytics for any Git repository the user has access to — local or remote, public or private, hosted anywhere (GitHub, GitLab, Bitbucket, Gitea, self-hosted, or purely local).

### Core Goals
1. **GitHub Contributors fidelity:** Overall activity chart (*Commits over time*) with interactive date-range brush slider, period/metric selectors (`Commits`, `Additions ++`, `Deletions --`), branch & merge-commit controls, and ranked contributor cards (`#1`, `#2`, ...) with synchronized mini-charts sharing a common X and Y scale.
2. **Universal Git access:** Works with local folders (strictly read-only) and remote Git URLs via system Git credentials (SSH agent, Git Credential Manager) or an optional Personal Access Token stored in the OS keychain, backed by local bare-clone caches.
3. **Deep "who did what" visibility:** Drill down into any contributor to inspect their commits, top modified files and directories, and language/extension breakdown within the selected period.
4. **Clean, trustworthy numbers:** Automatic `.mailmap` import + manual author alias merging across repos, and dynamic noise filtering (lock files, generated code, `vendor/`, `dist/`, custom globs) without re-indexing.
5. **Multi-repository aggregation & export:** Combine multiple repositories (and saved workspace groups) into one unified contributor view, and export summaries, commit logs, or visual snapshots to **CSV**, **JSON**, and **PNG**.
6. **Native lightweight footprint:** Single ~10–15 MB desktop binary with zero bundled Chromium (OS native WebView via Wails v2).

### Non-Goals (YAGNI for v1)
- No web server mode, cloud sync, or multi-user backend.
- No Git write operations (commits, pushes, checkouts, rebases) — strictly read-only analytics.
- No Pull Request / Issue / Code Review API scraping (pure Git commit history ensures uniform, rate-limit-free operation across every Git host).

---

## 2. Technology Stack

| Layer | Choice | Rationale |
|---|---|---|
| Desktop container | **Wails v2** | Cross-platform native binary (~10–15 MB) using system WebView (WebView2 / WebKit), zero Chromium bloat. |
| Backend language | **Go 1.26+** | Already installed; fast streaming subprocess I/O and goroutine parallelism for multi-repo sync. |
| Git integration | System `git` CLI (`exec.CommandContext`) | Reuses user's SSH keys, `~/.gitconfig`, Git Credential Manager, and native Git packfile performance. |
| Local database / cache | **SQLite** via `modernc.org/sqlite` (pure Go, no CGO) | Single-file local cache, zero C compiler needed for cross-platform builds, instant dynamic re-filtering. |
| Secret storage | `zalando/go-keyring` | Stores optional HTTPS PATs in Windows Credential Manager / macOS Keychain / Linux Secret Service. |
| Frontend | **React 19 + TypeScript + Vite** | Strict typing aligned with Wails auto-generated TS bindings. |
| Styling | **Tailwind CSS** | Fast implementation of GitHub Dark (and optional Light) visual tokens. |
| Charts | **Apache ECharts** | High-performance canvas rendering, native `dataZoom` brush slider with overview sparkline, PNG canvas export. |
| State management | **Zustand** | Minimal, clean state for selected repositories, filters, date window, and active drill-down. |
| Frontend PNG capture | `html-to-image` + ECharts `getDataURL` | Crisp full-dashboard or single-chart PNG export saved via native Wails file dialog. |
| Testing | Go `testing` + **Vitest** | Real temp-repo integration tests in Go; fast unit tests for chart transforms and state in TS. |

---

## 3. Architecture & Module Boundaries

The backend separates Wails IPC (`app.go`) from focused, independently testable packages under `internal/`:

```text
GitCheckCommits/
├── main.go                     # Wails app bootstrap, window config, asset embedding
├── app.go                      # Thin Wails-bound service layer (IPC methods + event emitters)
├── wails.json                  # Wails project configuration
├── go.mod / go.sum
├── internal/
│   ├── gitexec/                # Safe git command runner (context timeout/cancel, env, GIT_TERMINAL_PROMPT=0)
│   ├── keyring/                # Credential store wrapper (OS keychain + in-memory test double)
│   ├── repo/                   # Repo manager: local validation, remote bare clone/fetch, branch listing
│   ├── gitlog/                 # Streaming `git log --numstat` parser (renames, binaries, merges)
│   ├── store/                  # SQLite migrations, batch writers, query repositories, workspaces
│   ├── identity/               # `.mailmap` parser, email normalization, alias groups, duplicate suggestions
│   ├── filter/                 # Glob noise-rule matcher & default presets
│   ├── analytics/              # Timeline bucketing, contributor ranking, drill-down, multi-repo aggregation
│   └── exporter/               # CSV & JSON report writers
└── frontend/
    ├── package.json
    ├── vite.config.ts
    └── src/
        ├── api/                # Typed wrapper over Wails bindings + event listeners
        ├── store/              # Zustand store (repos, workspaces, filters, range, drill-down)
        ├── utils/              # Date bucketing labels, number formatting, color/initials helpers
        └── components/
            ├── sidebar/        # Repo list, multi-select checkboxes, workspaces, sync status
            ├── dashboard/      # Header filters, OverviewCard, ContributorGrid, ContributorCard
            ├── charts/         # OverviewChart (with dataZoom), ContributorMiniChart, LanguageChart
            ├── drilldown/      # ContributorDrawer (Commits, Files & Dirs, Languages tabs)
            └── modals/         # AddLocal/RemoteRepo, AliasManager, NoiseFilterEditor, ExportModal
```

### Dependency Rules
- `gitexec`, `gitlog`, `filter` have **no** dependency on `store` or Wails — pure Go packages testable in isolation.
- `store` depends only on `modernc.org/sqlite` and domain structs.
- `analytics` reads from `store`, applies `identity` + `filter`, and returns clean DTOs.
- `app.go` is the only Go file importing `github.com/wailsapp/wails/v2/pkg/runtime` (for native open/save dialogs and `EventsEmit`).

### Key Wails IPC Contract (`app.go`)

**Repository & Sync Methods:**
- `CheckGitAvailable() (GitStatus, error)`
- `PickLocalDirectory() (string, error)`
- `AddLocalRepo(path string, name string) (Repository, error)`
- `AddRemoteRepo(req AddRemoteRepoRequest) (Repository, error)` *(URL, optional name, optional PAT)*
- `RemoveRepo(repoID int64) error` *(deletes DB rows + bare cache if remote; never touches local user folder)*
- `ListRepos() ([]Repository, error)`
- `SyncRepo(repoID int64) error` / `SyncRepos(repoIDs []int64) error` / `CancelSync(repoID int64)`
- `ListBranches(repoIDs []int64) ([]BranchInfo, error)`

**Workspaces (Saved Multi-Repo Groups):**
- `ListWorkspaces() ([]Workspace, error)`
- `SaveWorkspace(ws WorkspaceInput) (Workspace, error)`
- `DeleteWorkspace(id int64) error`

**Analytics & Drill-Down:**
- `GetDashboard(query AnalyticsQuery) (DashboardResponse, error)`
- `GetContributorDetail(query ContributorDetailQuery) (ContributorDetailResponse, error)`

**Aliases & Noise Filter:**
- `ListAliases() (AliasState, error)` *(groups, ungrouped identities, auto-suggested duplicates)*
- `SaveAliasGroup(req SaveAliasGroupRequest) (AliasGroup, error)`
- `DeleteAliasGroup(groupID int64) error`
- `ImportMailmap(repoID int64) (int, error)`
- `ListNoiseRules() ([]NoiseRule, error)`
- `SaveNoiseRules(rules []NoiseRule) error`
- `ResetNoiseRulesToDefault() ([]NoiseRule, error)`

**Export:**
- `ExportCSV(query AnalyticsQuery, mode string) (string, error)` *(mode: `"summary"` | `"commits"`, opens native Save dialog)*
- `ExportJSON(query AnalyticsQuery) (string, error)`
- `SavePNGFile(defaultName string, base64Data string) (string, error)`

**Backend → Frontend Events:**
- `sync:progress` — `{ repoId, stage: "cloning"|"fetching"|"indexing"|"done"|"error"|"cancelled", processedCommits, message }`

---

## 4. Data Ingestion, Sync & SQLite Schema

### Local vs. Remote Repositories
- **Local repository:** Validated via `git -C <path> rev-parse --git-dir`. Accessed strictly read-only; no git config or working-tree mutations.
- **Remote repository:**
  - Stored in `<os.UserConfigDir()>/GitCheckCommits/repos/<sha256(canonicalURL)[:16]>.git`.
  - First add runs `git clone --bare <url> <cachePath>`.
  - Subsequent sync runs `git -C <cachePath> fetch --all --prune`.
  - All git commands run with `GIT_TERMINAL_PROMPT=0`.
  - If an optional PAT is saved for `repoID` in OS keyring, it is supplied only for that process execution via a short-lived `GIT_ASKPASS` helper script/command (cleaned up via `defer`), never written to `.git/config` or SQLite.

### Streaming `git log` Parser (`internal/gitlog`)
To index commits in O(1) memory even for 100k+ commit repositories:
- Command:
  ```text
  git -C <repoPath> log --all --numstat -M --date=unix --format=%x1e%H%x1f%aN%x1f%aE%x1f%at%x1f%P%x1f%s
  ```
  *(`-M` makes rename detection deterministic regardless of user `~/.gitconfig`; parser handles both plain paths and rename syntax `dir/{old => new}` / `old => new`.)*
- `bufio.Scanner` with an expanded buffer (up to 4 MB per line for massive commit subjects/paths) streams records into transaction batches of 1,000 commits written to SQLite.
- `is_merge` is set to `1` when parent hash list `%P` contains more than 1 SHA.
- Binary files (`-\t-\t<path>`) are stored with `additions = 0, deletions = 0, is_binary = 1`.

### Branch Indexing & Incremental Sync
- Branch tips are retrieved via `git for-each-ref --format=%(refname:short)%09%(objectname) refs/heads refs/remotes` (deduplicating `origin/HEAD` and matching local vs remote branches for bare vs local repos).
- For each indexed branch, we populate `branch_commits(repo_id, branch_name, commit_sha)` using `git rev-list <branch>`.
- **Incremental update:** Compare stored `branch_tips.head_sha` with current tip:
  - Same SHA → skip branch.
  - Old SHA is ancestor of new SHA (`git merge-base --is-ancestor <old> <new>`) → parse only `<old>..<new>` and insert new `commits`, `commit_files`, and `branch_commits`.
  - Non-ancestor (force-push / rebase) → rebuild `branch_commits` for that branch and insert any missing commit SHAs, then prune orphaned commits no longer referenced by any branch.

### SQLite Schema (`<UserConfigDir>/GitCheckCommits/cache.db`)
SQLite runs in `WAL` mode with `foreign_keys = ON`.

```sql
CREATE TABLE repositories (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    name             TEXT NOT NULL,
    source_type      TEXT NOT NULL CHECK (source_type IN ('local', 'remote')),
    source_location  TEXT NOT NULL UNIQUE, -- local path or sanitized remote URL
    cache_path       TEXT NOT NULL,        -- same as source_location for local; bare dir for remote
    default_branch   TEXT NOT NULL DEFAULT '',
    has_token        INTEGER NOT NULL DEFAULT 0,
    last_synced_at   INTEGER,              -- unix timestamp
    last_error       TEXT NOT NULL DEFAULT '',
    created_at       INTEGER NOT NULL
);

CREATE TABLE branch_tips (
    repo_id          INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    branch_name      TEXT NOT NULL,
    head_sha         TEXT NOT NULL,
    PRIMARY KEY (repo_id, branch_name)
);

CREATE TABLE commits (
    repo_id          INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    sha              TEXT NOT NULL,
    author_name      TEXT NOT NULL,
    author_email     TEXT NOT NULL,        -- raw email
    author_email_norm TEXT NOT NULL,       -- lower(trim(email))
    authored_at      INTEGER NOT NULL,     -- unix seconds
    subject          TEXT NOT NULL,
    parent_count     INTEGER NOT NULL,
    is_merge         INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (repo_id, sha)
);
CREATE INDEX idx_commits_repo_date ON commits(repo_id, authored_at);
CREATE INDEX idx_commits_email_norm ON commits(author_email_norm);

CREATE TABLE commit_files (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    repo_id          INTEGER NOT NULL,
    commit_sha       TEXT NOT NULL,
    file_path        TEXT NOT NULL,
    extension        TEXT NOT NULL,        -- lowercase ext (e.g. ".go", ".ts", "(none)")
    additions        INTEGER NOT NULL DEFAULT 0,
    deletions        INTEGER NOT NULL DEFAULT 0,
    is_binary        INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (repo_id, commit_sha) REFERENCES commits(repo_id, sha) ON DELETE CASCADE
);
CREATE INDEX idx_commit_files_lookup ON commit_files(repo_id, commit_sha);

CREATE TABLE branch_commits (
    repo_id          INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    branch_name      TEXT NOT NULL,
    commit_sha       TEXT NOT NULL,
    PRIMARY KEY (repo_id, branch_name, commit_sha)
);
CREATE INDEX idx_branch_commits_sha ON branch_commits(repo_id, commit_sha);

CREATE TABLE alias_groups (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    canonical_name   TEXT NOT NULL,
    canonical_email  TEXT NOT NULL,
    avatar_color     TEXT NOT NULL DEFAULT ''
);

CREATE TABLE alias_members (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id         INTEGER NOT NULL REFERENCES alias_groups(id) ON DELETE CASCADE,
    match_email_norm TEXT NOT NULL UNIQUE,
    source           TEXT NOT NULL DEFAULT 'manual' -- 'manual' | 'mailmap'
);

CREATE TABLE noise_rules (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    pattern          TEXT NOT NULL UNIQUE,
    category         TEXT NOT NULL,        -- 'lockfile' | 'build' | 'generated' | 'custom'
    enabled          INTEGER NOT NULL DEFAULT 1,
    is_preset        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE workspaces (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    name             TEXT NOT NULL UNIQUE,
    created_at       INTEGER NOT NULL
);

CREATE TABLE workspace_repos (
    workspace_id     INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    repo_id          INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    PRIMARY KEY (workspace_id, repo_id)
);

CREATE TABLE settings (
    key              TEXT PRIMARY KEY,
    value            TEXT NOT NULL
);
```

---

## 5. Analytics Engine

### Query Parameters (`AnalyticsQuery`)
- `RepoIDs []int64` (1 or more repositories)
- `BranchMode string` — `"default"` (each repo's default branch), `"all"` (all indexed branches, deduplicated by `(repo_id, sha)`), or `"specific"` with `BranchName` (for single-repo or matching branch name across repos)
- `ExcludeMerges bool` (default `true`)
- `FromUnix / ToUnix *int64` (optional date window; `nil` = full history)
- `Metric string` — `"commits"` | `"additions"` | `"deletions"` (controls chart values & contributor ranking)
- `Granularity string` — `"auto"` | `"day"` | `"week"` | `"month"` (`"auto"` picks `"week"` by default, matching GitHub; switches to `"day"` if active window < 60 days)
- `NoiseFilterEnabled bool` (default `true`)
- `HideNoiseOnlyCommits bool` (default `false`)
- `SearchAuthor string` (optional substring filter)

### Calculation Semantics
1. **Commit selection:** Filter commits matching `RepoIDs`, branch scope, `ExcludeMerges`, and date range.
2. **Noise filtering (dynamic):** For each commit's `commit_files`, paths matching any enabled `noise_rules` glob pattern (using doublestar glob matching) are excluded from `additions` and `deletions` sums. If `HideNoiseOnlyCommits` is enabled and a commit has ≥1 file and 100% of its files are noisy, the commit is excluded from commit counts as well.
   - **Default noise presets:**
     - Lockfiles: `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `go.sum`, `Cargo.lock`, `poetry.lock`, `composer.lock`, `Gemfile.lock`, `**/package-lock.json`, `**/yarn.lock`, `**/pnpm-lock.yaml`
     - Build/vendor: `vendor/**`, `node_modules/**`, `dist/**`, `build/**`, `.next/**`, `out/**`
     - Generated/minified: `**/*.min.js`, `**/*.min.css`, `**/*.map`, `**/*.pb.go`, `**/*.generated.*`
3. **Identity resolution:** Each commit's `author_email_norm` maps to an `AliasGroup` if present in `alias_members`; otherwise it forms a standalone contributor keyed by `author_email_norm` (using the most recent `author_name` seen for that email).
   - **Auto-duplicate suggestions:** Identifies pairs of ungrouped identities sharing the same normalized `author_name` or matching GitHub noreply local-part (`12345+username@users.noreply.github.com` ↔ `username@...`).
   - **`.mailmap` import:** Parses standard Git `.mailmap` lines (`Proper Name <proper@email> <commit@email>`, etc.) from the repository root (or `git show HEAD:.mailmap` for bare repos) into `alias_groups`/`alias_members`.
4. **Timeline & Ranking:**
   - Generates a contiguous sequence of bucket timestamps from the earliest to latest commit in the selected range (so empty weeks appear as `0`, matching GitHub's timeline).
   - Computes two series:
     - `FullTimeline`: always spans the repo's full date range (for the upper chart's `dataZoom` brush background so the user can always expand back out).
     - `WindowBuckets`: buckets inside `[FromUnix, ToUnix]` used for all contributor mini-charts.
   - Computes `SharedMaxY` across all visible contributor mini-charts in the active window so card heights are directly comparable.
   - Ranks contributors `#1..N` descending by selected `Metric` (tie-breaker: total commits, then additions, then name). Contributors with `0` commits in the active window are omitted.
5. **Multi-Repo Aggregation:**
   - All selected `RepoIDs` are queried together; commits are keyed by `(repo_id, sha)` so identical SHAs in forked repos don't collide.
   - Each contributor summary includes `RepoBreakdown: []{ repoId, repoName, commits, additions, deletions }`.
6. **Contributor Drill-Down (`GetContributorDetail`):**
   - **Commits tab:** Paginated/searchable list of the contributor's commits in the active window, with repo badge, subject, timestamp, `+add / -del`, and expandable file-level diff stats (indicating noise-filtered and binary files).
   - **Files & Directories tab:** Top directories (depth 1–2 aggregation) and top files ranked by commit touches and changed lines (`additions + deletions`).
   - **Languages / Extensions tab:** Breakdown by file extension (mapped to human-readable language labels like `.go` → Go, `.ts/.tsx` → TypeScript, etc.) with lines changed, file touches, and percentage share.

---

## 6. UI/UX Specification

### Visual Design
- **Default Theme (GitHub Dark):**
  - App background: `#0d1117`
  - Card / panel surface: `#0d1117` / `#161b22`
  - Subtle borders: `#30363d`
  - Primary bar accent: `#1f6feb` (hover `#388bfd`)
  - Additions (`++`): `#3fb950`
  - Deletions (`--`): `#f85149`
  - Primary text: `#e6edf3`, secondary text: `#8b949e`
- **Optional Light Theme** toggleable in settings.

### Screen Layout (3 Zones)
1. **Collapsible Left Sidebar (~240px):**
   - Header with app title + collapse toggle.
   - **Workspaces** dropdown/pills (quick switch between saved repo groups).
   - **Repositories** list with multi-select checkboxes, source badge (`local` / `remote`), last-synced time, hover refresh/remove actions, and inline sync progress bar + cancel button.
   - Primary actions: **+ Add Local Repo** (native folder picker) and **+ Add Remote URL** (modal with URL, optional name, optional PAT, and connection test).
   - Footer utility buttons: **Aliases** (with badge if duplicate suggestions exist), **Noise Filter**, **Settings**.
2. **Top Filter Bar (Header):**
   - Title: `Contributors` + dynamic subtitle (e.g., *«Contributions per week to main, excluding merge commits • 12 noise rules active»*).
   - Right-aligned controls:
     - `Branch` dropdown (`Default (main)`, specific branch, `All branches`)
     - `Period` dropdown (`All`, `Last 30 days`, `Last 3 months`, `Last year`, `Custom`)
     - `Contributions` dropdown (`Commits`, `Additions`, `Deletions`)
     - Quick toggles: `Exclude merges`, `Noise filter`
     - `Export` button (CSV / JSON / PNG)
3. **Main Dashboard Workspace:**
   - **Overview Card («Commits over time»):**
     - Subtitle: `Weekly from <start> to <end>` (adapts to Daily/Monthly).
     - ECharts bar chart with dashed horizontal/vertical gridlines, right-aligned Y-axis (`Contributions`), and interactive **bottom `dataZoom` brush slider** with mini sparkline preview.
     - Dragging brush handles debounces (~100 ms) and triggers `GetDashboard` for the new `[FromUnix, ToUnix]`, updating Period to `Custom` and re-rendering all contributor cards.
   - **Contributor Toolbar:** Total summary (`N contributors • X commits • +Y / -Z`) + quick author search input.
   - **Contributor Cards Grid (responsive 2–3 columns):**
     - Card header: Avatar (deterministic offline initials circle by default; optional Gravatar/GitHub avatar lookup gated by `settings.avatars_online_enabled = "false"`, cached locally on disk), Contributor Name, Rank pill (`#1`, `#2`...), overflow menu (`...` → *View details*, *Merge alias*, *Export card PNG*).
     - Stats line: `94 commits` `15 661 ++` `7 280 --` (and subtle repo pills if multi-repo mode is active).
     - Mini ECharts bar chart locked to the active window's X axis and `SharedMaxY` Y axis, with hover tooltip showing exact date bucket and counts.
     - Progressive rendering: renders top 30 cards initially with a **«Show more»** button so repositories with hundreds of contributors stay snappy.

### Secondary Views / Modals
- **Contributor Drill-Down Drawer** (slide-over wide panel preserving current scroll & brush range): Header summary + repo breakdown + 3 tabs (*Commits*, *Files & Directories*, *Languages*).
- **Alias Manager Modal:** Suggested duplicates section (1-click Merge), `.mailmap` import button, manual multi-select merge into canonical group, unmerge action.
- **Noise Filter Modal:** Toggleable preset categories, add/remove custom glob patterns, toggle `Hide noise-only commits`, live impact indicator (files & lines excluded in current selection).
- **Export Modal:** Choose CSV (Contributors summary or Commit log), JSON (full report with active filters & timelines), or PNG (Overview chart, single card, or full dashboard), saved via native OS file dialog.

---

## 7. Security & Edge-Case Handling

### Security
- **Zero credential leakage:** PATs are stored strictly in OS keyring (`go-keyring`), keyed by `GitCheckCommits:repo:<id>`. Sanitized URLs (userinfo stripped) are stored in SQLite and displayed in UI/logs.
- **No hanging git prompts:** Every `git` invocation sets `GIT_TERMINAL_PROMPT=0` and `GCM_INTERACTIVE=never` so background `git` commands never block waiting for interactive input. Already-configured SSH keys and stored OS Git Credential Manager entries work automatically; if authentication fails, the app surfaces a clear prompt allowing the user to enter/update a PAT or check SSH access.
- **Command safety:** All `git` calls use `exec.CommandContext(ctx, gitBin, args...)` with argument slices (never shell interpolation) and `--` separators before paths/revisions.
- **Read-only local repos:** Local directories are never written to, fetched into automatically without user consent, or deleted by the app.

### Edge Cases
| Scenario | Handling |
|---|---|
| `git` not found in `PATH` | Startup check displays clear onboarding banner with install link and manual path picker for `git.exe`/`git`. |
| Empty repo (0 commits) | Sync succeeds gracefully; dashboard shows clean empty state instead of error. |
| Detached HEAD | Treated as virtual branch `HEAD (<short-sha>)` so analytics still work. |
| Renamed files in `--numstat` | Parser resolves `a/{b => c}/d.go` → `a/c/d.go` and `old.go => new.go` → `new.go` accurately. |
| Binary files in `--numstat` | Parsed as `is_binary = 1`, `additions = 0`, `deletions = 0`; shown in drill-down with `binary` badge. |
| Force-push / rewritten branch | Detected via `git merge-base --is-ancestor`; triggers clean branch re-index and orphan cleanup. |
| Huge repos (50k–200k+ commits) | Streaming scanner + batched SQLite transactions + `sync:progress` events + cancel button + paginated contributor cards. |
| Offline / network failure | Cached SQLite data remains 100% browsable; failed `fetch` shows non-blocking toast with retry. |
| Auth failure on remote URL | Friendly error prompt offering to enter/update PAT or verify SSH key. |

---

## 8. Testing Strategy

### Backend Tests (`go test ./...`)
1. **`internal/gitlog` & `internal/repo` integration tests:** Create real temporary Git repos using `t.TempDir()` and `git init/commit/merge/mv` (including binary files, renames, multiple branches, force-push via `git reset --hard`, and `.mailmap`). Verify exact parsed output and incremental sync correctness.
2. **`internal/store` & `internal/analytics` tests:** Run against in-memory SQLite (`file::memory:?cache=shared`) to verify:
   - Commits / Additions / Deletions parity with `git log`
   - `excludeMerges` on/off and branch scoping (`default`, specific, `all`)
   - Weekly/daily/monthly bucketing with contiguous zero-filled gaps and `SharedMaxY`
   - Alias grouping, `.mailmap` import, and duplicate suggestions
   - Dynamic noise filtering (`vendor/**`, lockfiles, custom globs, `HideNoiseOnlyCommits`)
   - Multi-repo aggregation without SHA collisions and accurate per-repo breakdown
   - Contributor drill-down (commits, directory aggregation, language breakdown)
3. **`internal/exporter` tests:** Validate CSV escaping/headers and JSON schema completeness.

### Frontend Tests (`vitest`)
- Chart series builders (X-axis alignment, `SharedMaxY` enforcement, empty buckets, date labels).
- Zustand filter/brush synchronization logic.
- Number & percentage formatting utilities.

### Manual Smoke Verification
- Test on a real local repository, a public remote HTTPS repo, and a private remote repo (SSH / PAT).
- Verify brush drag performance, multi-repo switching, alias merging, noise toggle impact, drill-down accuracy, and CSV/JSON/PNG file exports.

---

## 9. Packaging & Documentation

- **Desktop Builds:** Wails production build (`wails build`) for native Windows `.exe` (with optional NSIS installer), plus cross-platform GitHub Actions workflow template for Windows / macOS / Linux release artifacts.
- **README Polish:** After implementation is verified, author a clean, well-structured `README.md` with badges, feature overview, screenshots of the built app, installation/build instructions, and architecture summary — styled in the spirit of `github.com/krl76/VeyonMacOS`.

# GitCheckCommits Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build **GitCheckCommits**, a lightweight cross-platform desktop application (Wails v2 + Go + React/TypeScript + ECharts + SQLite) that delivers GitHub *Insights → Contributors*-grade commit analytics with local & remote repository support, contributor drill-down, alias merging, dynamic noise filtering, multi-repo aggregation, and CSV/JSON/PNG export.

**Architecture:** A thin Wails v2 host (`main.go`, `app.go`) binds focused, independently testable Go packages under `internal/` (`gitexec`, `keyring`, `gitlog`, `store`, `repo`, `identity`, `filter`, `analytics`, `exporter`) to a React 19 + TypeScript + Tailwind + Apache ECharts + Zustand frontend. Git history is ingested via streaming `git log --numstat -M` into a local pure-Go SQLite cache (`modernc.org/sqlite`), enabling instant dynamic re-filtering, alias merging, and multi-repo aggregation without re-running `git`.

**Tech Stack:** Go 1.26+, Wails v2, `modernc.org/sqlite`, `github.com/zalando/go-keyring`, `github.com/bmatcuk/doublestar/v4`, React 19, TypeScript, Vite, Tailwind CSS, Apache ECharts, Zustand, `html-to-image`, `lucide-react`, Vitest.

**Spec:** [docs/superpowers/specs/2026-12-03-gitcheckcommits-design.md](../specs/2026-12-03-gitcheckcommits-design.md)

## Global Constraints

- **Go version:** Go 1.26+ (`go.mod` minimum `go 1.24`). Pure-Go SQLite (`modernc.org/sqlite`) — zero CGO requirement.
- **Desktop runtime:** Wails v2 native system WebView (WebView2 on Windows, WebKit on macOS/Linux) — zero bundled Chromium.
- **Git safety:** Every `git` invocation MUST use `exec.CommandContext(ctx, gitBin, args...)` (never shell interpolation), set `GIT_TERMINAL_PROMPT=0` and `GCM_INTERACTIVE=never`, and use `--` before paths/revisions. Local user repos are strictly read-only.
- **Secret safety:** Never write PATs to SQLite, `.git/config`, URLs, or logs. Store optional PATs exclusively in OS keyring (`GitCheckCommits:repo:<id>`).
- **Default analytics behavior:** Default branch (`main`/`master`), `excludeMerges = true`, `noiseFilterEnabled = true`, `hideNoiseOnlyCommits = false`, `avatars_online_enabled = "false"`, weekly bucketing (`day` when window < 60 days), shared X and Y scale across all contributor mini-charts.
- **Visual design:** GitHub Dark default palette (`#0d1117` bg, `#161b22` surface, `#30363d` border, `#1f6feb` bar blue, `#3fb950` `++`, `#f85149` `--`, `#e6edf3` primary text, `#8b949e` muted text), with optional Light theme.
- **Shell note (Windows dev host):** Run commands in PowerShell 5.1 syntax (`;` instead of `&&`) when executing on Windows.

---

## File Structure Overview

```text
GitCheckCommits/
├── go.mod / go.sum
├── wails.json
├── main.go                              # Wails desktop bootstrap & embedded frontend assets
├── app.go                               # Thin Wails IPC service + injectable dialog/event hooks
├── app_test.go                          # Unit tests for App IPC methods without GUI
├── internal/
│   ├── gitexec/
│   │   ├── runner.go                    # Safe git runner, SanitizeURL, GIT_ASKPASS helper
│   │   └── runner_test.go
│   ├── keyring/
│   │   ├── keyring.go                   # TokenStore interface, OSStore, MemoryStore
│   │   └── keyring_test.go
│   ├── gitlog/
│   │   ├── parser.go                    # Streaming `git log --numstat -M` parser, renames, binary
│   │   └── parser_test.go
│   ├── store/
│   │   ├── models.go                    # Domain & storage structs
│   │   ├── migrations.go                # SQLite schema + default noise presets
│   │   ├── store.go                     # DB open, WAL, batch writes, queries, CRUD
│   │   └── store_test.go
│   ├── repo/
│   │   ├── manager.go                   # Local/remote repo registration, bare clone/fetch, incremental sync
│   │   └── manager_test.go
│   ├── identity/
│   │   ├── identity.go                  # Email norm, `.mailmap` parser, alias resolution, duplicate suggestions
│   │   └── identity_test.go
│   ├── filter/
│   │   ├── noise.go                     # Doublestar glob noise matcher + default presets
│   │   └── noise_test.go
│   ├── analytics/
│   │   ├── types.go                     # Query & response DTOs
│   │   ├── engine.go                    # Dashboard bucketing, SharedMaxY, ranking, multi-repo, drill-down
│   │   └── engine_test.go
│   └── exporter/
│       ├── exporter.go                  # CSV (summary & commits) + JSON writers
│       └── exporter_test.go
├── frontend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── vite.config.ts
│   ├── vitest.config.ts
│   ├── index.html
│   └── src/
│       ├── main.tsx
│       ├── index.css                    # Tailwind + GitHub Dark/Light CSS variables
│       ├── App.tsx                      # Root 3-zone layout + modal/drawer orchestration
│       ├── api/
│       │   ├── types.ts                 # Mirror of Go DTOs
│       │   └── client.ts                # Typed Wails IPC client + sync:progress listener
│       ├── store/
│       │   ├── useAppStore.ts           # Zustand global state
│       │   └── useAppStore.test.ts
│       ├── utils/
│       │   ├── format.ts                # Number/date/avatar/language helpers
│       │   ├── format.test.ts
│       │   ├── chartOptions.ts          # ECharts option builders (Overview, MiniCard, Language)
│       │   └── chartOptions.test.ts
│       └── components/
│           ├── sidebar/Sidebar.tsx
│           ├── dashboard/
│           │   ├── FilterHeader.tsx
│           │   ├── OverviewCard.tsx
│           │   ├── ContributorCard.tsx
│           │   └── ContributorGrid.tsx
│           ├── charts/
│           │   ├── EChartBox.tsx
│           │   ├── OverviewChart.tsx
│           │   ├── ContributorMiniChart.tsx
│           │   └── LanguageChart.tsx
│           ├── drilldown/ContributorDrawer.tsx
│           └── modals/
│               ├── AddRemoteModal.tsx
│               ├── AliasManagerModal.tsx
│               ├── NoiseFilterModal.tsx
│               ├── ExportModal.tsx
│               └── SettingsModal.tsx
├── .github/workflows/release.yml
└── README.md
```

---

### Task 1: Project Scaffold (Wails v2 + Go Module + React/TS/Tailwind/ECharts/Vitest)

**Files:**
- Create: `go.mod`
- Create: `wails.json`
- Create: `main.go`
- Create: `app.go`
- Create: `frontend/package.json`
- Create: `frontend/tsconfig.json`
- Create: `frontend/vite.config.ts`
- Create: `frontend/vitest.config.ts`
- Create: `frontend/index.html`
- Create: `frontend/src/main.tsx`
- Create: `frontend/src/index.css`
- Create: `frontend/src/App.tsx`
- Create: `frontend/src/App.test.tsx`
- Modify: `.gitignore`

**Interfaces:**
- Produces: Buildable Wails v2 Go module `github.com/krl76/GitCheckCommits` and tested Vite/React/Vitest frontend workspace in `frontend/`.

- [ ] **Step 1: Install Wails v2 CLI and initialize Go module**

Run:
```powershell
go install github.com/wailsapp/wails/v2/cmd/wails@latest
wails version
go mod init github.com/krl76/GitCheckCommits
```
Expected: `wails version` prints `v2.x.x` and `go.mod` is created.

- [ ] **Step 2: Add Go dependencies and `.gitignore`**

Create `.gitignore`:
```gitignore
# Build outputs
build/bin/
frontend/dist/
frontend/node_modules/
frontend/wailsjs/

# Local caches & OS files
*.db
*.db-wal
*.db-shm
.DS_Store
Thumbs.db
```

Run:
```powershell
go get github.com/wailsapp/wails/v2@latest
go get modernc.org/sqlite@latest
go get github.com/zalando/go-keyring@latest
go get github.com/bmatcuk/doublestar/v4@latest
```
Expected: All 4 packages resolve cleanly with exit code 0.

- [ ] **Step 3: Create `wails.json`, `main.go`, and initial `app.go`**

Create `wails.json`:
```json
{
  "$schema": "https://wails.io/schemas/config.v2.json",
  "name": "GitCheckCommits",
  "outputfilename": "GitCheckCommits",
  "frontend:install": "npm install",
  "frontend:build": "npm run build",
  "frontend:dev:watcher": "npm run dev",
  "frontend:dev:serverUrl": "auto",
  "author": {
    "name": "krl76"
  }
}
```

Create `main.go`:
```go
package main

import (
	"embed"
	"log"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	app := NewApp()

	err := wails.Run(&options.App{
		Title:            "GitCheckCommits",
		Width:            1360,
		Height:           880,
		MinWidth:         960,
		MinHeight:        640,
		BackgroundColour: &options.RGBA{R: 13, G: 17, B: 23, A: 1},
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		OnStartup:  app.startup,
		OnShutdown: app.shutdown,
		Bind: []any{
			app,
		},
	})
	if err != nil {
		log.Fatal(err)
	}
}
```

Create initial `app.go`:
```go
package main

import "context"

type App struct {
	ctx context.Context
}

func NewApp() *App {
	return &App{}
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
}

func (a *App) shutdown(ctx context.Context) {}

func (a *App) Ping() string {
	return "pong"
}
```

- [ ] **Step 4: Scaffold `frontend/` with React 19, TypeScript, Tailwind CSS v4, ECharts, Zustand, Vitest**

Create `frontend/package.json`:
```json
{
  "name": "gitcheckcommits-frontend",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "test": "vitest run",
    "test:watch": "vitest"
  },
  "dependencies": {
    "echarts": "^5.6.0",
    "html-to-image": "^1.11.13",
    "lucide-react": "^0.475.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "zustand": "^5.0.3"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.0.9",
    "@testing-library/jest-dom": "^6.6.3",
    "@testing-library/react": "^16.2.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@vitejs/plugin-react": "^4.3.4",
    "jsdom": "^26.0.0",
    "tailwindcss": "^4.0.9",
    "typescript": "^5.7.3",
    "vite": "^6.2.0",
    "vitest": "^3.0.7"
  }
}
```

Create `frontend/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true,
    "skipLibCheck": true,
    "isolatedModules": true,
    "types": ["vitest/globals"]
  },
  "include": ["src"]
}
```

Create `frontend/vite.config.ts`:
```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
```

Create `frontend/vitest.config.ts`:
```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
  },
});
```

Create `frontend/index.html`:
```html
<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>GitCheckCommits</title>
  </head>
  <body class="bg-[#0d1117] text-[#e6edf3] antialiased selection:bg-[#1f6feb]/40">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

Create `frontend/src/index.css`:
```css
@import "tailwindcss";

:root {
  --bg-canvas: #0d1117;
  --bg-surface: #161b22;
  --bg-elevated: #21262d;
  --border-default: #30363d;
  --text-primary: #e6edf3;
  --text-muted: #8b949e;
  --accent-bar: #1f6feb;
  --accent-bar-hover: #388bfd;
  --stat-add: #3fb950;
  --stat-del: #f85149;
}

html.light {
  --bg-canvas: #ffffff;
  --bg-surface: #f6f8fa;
  --bg-elevated: #eaeef2;
  --border-default: #d0d7de;
  --text-primary: #1f2328;
  --text-muted: #656d76;
  --accent-bar: #0969da;
  --accent-bar-hover: #218bff;
  --stat-add: #1a7f37;
  --stat-del: #cf222e;
}

body {
  background-color: var(--bg-canvas);
  color: var(--text-primary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif;
}
```

Create `frontend/src/main.tsx`:
```tsx
import React from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import { App } from "./App";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
```

Create `frontend/src/App.tsx`:
```tsx
export function App() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <h1 className="text-xl font-semibold">GitCheckCommits</h1>
    </div>
  );
}
```

Create `frontend/src/App.test.tsx`:
```tsx
import { render, screen } from "@testing-library/react";
import { App } from "./App";

describe("App shell", () => {
  it("renders title", () => {
    render(<App />);
    expect(screen.getByText("GitCheckCommits")).toBeTruthy();
  });
});
```

- [ ] **Step 5: Install npm packages and verify Go + Frontend build & tests**

Run:
```powershell
Set-Location E:\Projects\GitCheckCommits\frontend; npm install; npm test; npm run build
Set-Location E:\Projects\GitCheckCommits; go mod tidy; go build ./...
```
Expected: `npm test` passes (1/1), `npm run build` produces `frontend/dist/`, `go build ./...` exits with code 0.

- [ ] **Step 6: Commit scaffold**

Run:
```powershell
git add .gitignore go.mod go.sum wails.json main.go app.go frontend/package.json frontend/package-lock.json frontend/tsconfig.json frontend/vite.config.ts frontend/vitest.config.ts frontend/index.html frontend/src/
git commit -m "chore: scaffold Wails v2 Go and React/TypeScript/Vitest workspace"
```

---

### Task 2: Safe Git Runner (`internal/gitexec`) & OS Keyring Wrapper (`internal/keyring`)

**Files:**
- Create: `internal/gitexec/runner.go`
- Create: `internal/gitexec/runner_test.go`
- Create: `internal/keyring/keyring.go`
- Create: `internal/keyring/keyring_test.go`

**Interfaces:**
- Consumes: standard library `os/exec`, `context`, `github.com/zalando/go-keyring`.
- Produces:
  - `gitexec.GitStatus{Available bool, Version string, BinaryPath string}`
  - `gitexec.Runner`: `NewRunner(gitBin string) *Runner`, `SetBinary(path string)`, `CheckGit(ctx context.Context) GitStatus`, `Run(ctx context.Context, dir string, token string, args ...string) (string, error)`, `StartStream(ctx context.Context, dir string, token string, args ...string) (*StreamCmd, error)`, `SanitizeURL(raw string) string`, `IsAuthError(err error) bool`
  - `keyring.TokenStore` interface: `Set(repoID int64, token string) error`, `Get(repoID int64) (string, error)`, `Delete(repoID int64) error`
  - `keyring.OSStore` and `keyring.MemoryStore`

- [ ] **Step 1: Write failing tests for `internal/keyring` and `internal/gitexec`**

Create `internal/keyring/keyring_test.go`:
```go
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
```

Create `internal/gitexec/runner_test.go`:
```go
package gitexec

import (
	"context"
	"io"
	"strings"
	"testing"
)

func TestCheckGitAndRun(t *testing.T) {
	r := NewRunner("")
	st := r.CheckGit(context.Background())
	if !st.Available || !strings.Contains(strings.ToLower(st.Version), "git version") {
		t.Fatalf("expected git available, got %+v", st)
	}

	out, err := r.Run(context.Background(), "", "", "--version")
	if err != nil || !strings.Contains(strings.ToLower(out), "git version") {
		t.Fatalf("unexpected Run output: %q err=%v", out, err)
	}
}

func TestStartStream(t *testing.T) {
	r := NewRunner("")
	sc, err := r.StartStream(context.Background(), "", "", "--version")
	if err != nil {
		t.Fatalf("StartStream failed: %v", err)
	}
	data, err := io.ReadAll(sc.Stdout)
	if err != nil {
		t.Fatalf("read stdout failed: %v", err)
	}
	if err := sc.Wait(); err != nil {
		t.Fatalf("Wait failed: %v", err)
	}
	if !strings.Contains(strings.ToLower(string(data)), "git version") {
		t.Fatalf("unexpected stream output: %q", string(data))
	}
}

func TestSanitizeURL(t *testing.T) {
	cases := map[string]string{
		"https://user:ghp_secret@github.com/krl76/repo.git": "https://github.com/krl76/repo.git",
		"https://ghp_onlytoken@gitlab.com/team/app.git":     "https://gitlab.com/team/app.git",
		"git@github.com:krl76/repo.git":                     "git@github.com:krl76/repo.git",
		"  https://github.com/krl76/repo.git  ":             "https://github.com/krl76/repo.git",
	}
	for in, want := range cases {
		if got := SanitizeURL(in); got != want {
			t.Errorf("SanitizeURL(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestIsAuthError(t *testing.T) {
	if !IsAuthError(&GitError{Stderr: "fatal: Authentication failed for 'https://github.com/a/b.git'"}) {
		t.Fatal("expected auth error to be detected")
	}
	if !IsAuthError(&GitError{Stderr: "Permission denied (publickey)."}) {
		t.Fatal("expected SSH permission denied to be detected")
	}
	if IsAuthError(&GitError{Stderr: "fatal: not a git repository"}) {
		t.Fatal("did not expect non-auth error to match")
	}
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `go test ./internal/keyring/... ./internal/gitexec/...`
Expected: FAIL (packages not implemented yet).

- [ ] **Step 3: Implement `internal/keyring/keyring.go` and `internal/gitexec/runner.go`**

Create `internal/keyring/keyring.go`:
```go
package keyring

import (
	"errors"
	"fmt"
	"sync"

	gokeyring "github.com/zalando/go-keyring"
)

const serviceName = "GitCheckCommits"

var ErrNotFound = errors.New("token not found")

type TokenStore interface {
	Set(repoID int64, token string) error
	Get(repoID int64) (string, error)
	Delete(repoID int64) error
}

type OSStore struct{}

func NewOSStore() *OSStore { return &OSStore{} }

func keyForRepo(repoID int64) string {
	return fmt.Sprintf("repo:%d", repoID)
}

func (s *OSStore) Set(repoID int64, token string) error {
	return gokeyring.Set(serviceName, keyForRepo(repoID), token)
}

func (s *OSStore) Get(repoID int64) (string, error) {
	v, err := gokeyring.Get(serviceName, keyForRepo(repoID))
	if errors.Is(err, gokeyring.ErrNotFound) {
		return "", ErrNotFound
	}
	return v, err
}

func (s *OSStore) Delete(repoID int64) error {
	err := gokeyring.Delete(serviceName, keyForRepo(repoID))
	if errors.Is(err, gokeyring.ErrNotFound) {
		return nil
	}
	return err
}

type MemoryStore struct {
	mu     sync.RWMutex
	tokens map[int64]string
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{tokens: make(map[int64]string)}
}

func (m *MemoryStore) Set(repoID int64, token string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.tokens[repoID] = token
	return nil
}

func (m *MemoryStore) Get(repoID int64) (string, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	v, ok := m.tokens[repoID]
	if !ok {
		return "", ErrNotFound
	}
	return v, nil
}

func (m *MemoryStore) Delete(repoID int64) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.tokens, repoID)
	return nil
}
```

Create `internal/gitexec/runner.go`:
```go
package gitexec

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"os/exec"
	"strings"
	"sync"
)

type GitStatus struct {
	Available  bool   `json:"available"`
	Version    string `json:"version"`
	BinaryPath string `json:"binaryPath"`
}

type GitError struct {
	Args   []string
	Stderr string
	Err    error
}

func (e *GitError) Error() string {
	msg := strings.TrimSpace(e.Stderr)
	if msg == "" && e.Err != nil {
		msg = e.Err.Error()
	}
	return fmt.Sprintf("git error: %s", msg)
}

func (e *GitError) Unwrap() error { return e.Err }

type StreamCmd struct {
	Stdout io.ReadCloser
	cmd    *exec.Cmd
	stderr *bytes.Buffer
	args   []string
}

func (s *StreamCmd) Wait() error {
	err := s.cmd.Wait()
	if err != nil {
		return &GitError{Args: s.args, Stderr: s.stderr.String(), Err: err}
	}
	return nil
}

type Runner struct {
	mu     sync.RWMutex
	gitBin string
}

func NewRunner(gitBin string) *Runner {
	if strings.TrimSpace(gitBin) == "" {
		gitBin = "git"
	}
	return &Runner{gitBin: gitBin}
}

func (r *Runner) SetBinary(path string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if strings.TrimSpace(path) == "" {
		r.gitBin = "git"
		return
	}
	r.gitBin = path
}

func (r *Runner) binary() string {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.gitBin
}

func (r *Runner) CheckGit(ctx context.Context) GitStatus {
	bin := r.binary()
	resolved, err := exec.LookPath(bin)
	if err != nil {
		return GitStatus{Available: false}
	}
	out, err := r.Run(ctx, "", "", "--version")
	if err != nil {
		return GitStatus{Available: false, BinaryPath: resolved}
	}
	return GitStatus{
		Available:  true,
		Version:    strings.TrimSpace(out),
		BinaryPath: resolved,
	}
}

func (r *Runner) prepareCmd(ctx context.Context, dir string, token string, args []string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, r.binary(), args...)
	if dir != "" {
		cmd.Dir = dir
	}
	env := append(os.Environ(),
		"GIT_TERMINAL_PROMPT=0",
		"GCM_INTERACTIVE=never",
		"LC_ALL=C",
	)
	if token != "" {
		// Pass token strictly via process environment (Git 2.31+ GIT_CONFIG_*), never in argv or disk.
		creds := token
		if !strings.Contains(creds, ":") {
			creds = "x-access-token:" + token
		}
		encoded := base64.StdEncoding.EncodeToString([]byte(creds))
		env = append(env,
			"GIT_CONFIG_COUNT=1",
			"GIT_CONFIG_KEY_0=http.extraheader",
			"GIT_CONFIG_VALUE_0=Authorization: Basic "+encoded,
		)
	}
	cmd.Env = env
	return cmd
}

func (r *Runner) Run(ctx context.Context, dir string, token string, args ...string) (string, error) {
	cmd := r.prepareCmd(ctx, dir, token, args)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return "", &GitError{
			Args:   args,
			Stderr: redactSecrets(stderr.String(), token),
			Err:    err,
		}
	}
	return stdout.String(), nil
}

func (r *Runner) StartStream(ctx context.Context, dir string, token string, args ...string) (*StreamCmd, error) {
	cmd := r.prepareCmd(ctx, dir, token, args)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	return &StreamCmd{
		Stdout: stdout,
		cmd:    cmd,
		stderr: &stderr,
		args:   args,
	}, nil
}

func SanitizeURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	u, err := url.Parse(trimmed)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return trimmed
	}
	u.User = nil
	return u.String()
}

func IsAuthError(err error) bool {
	if err == nil {
		return false
	}
	var ge *GitError
	text := err.Error()
	if errors.As(err, &ge) {
		text = ge.Stderr + " " + ge.Error()
	}
	lower := strings.ToLower(text)
	markers := []string{
		"authentication failed",
		"could not read username",
		"could not read password",
		"permission denied (publickey)",
		"repository not found",
		"http basic: access denied",
		"terminal prompts disabled",
		"401",
		"403",
	}
	for _, m := range markers {
		if strings.Contains(lower, m) {
			return true
		}
	}
	return false
}

func redactSecrets(s, token string) string {
	if token == "" {
		return s
	}
	return strings.ReplaceAll(s, token, "***")
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `go test -v ./internal/keyring/... ./internal/gitexec/...`
Expected: PASS for all tests.

- [ ] **Step 5: Commit**

Run:
```powershell
git add internal/keyring internal/gitexec
git commit -m "feat: add safe gitexec runner and OS keyring token store"
```

---

### Task 3: Streaming `git log --numstat` Parser (`internal/gitlog`)

**Files:**
- Create: `internal/gitlog/parser.go`
- Create: `internal/gitlog/parser_test.go`

**Interfaces:**
- Consumes: `internal/gitexec.Runner`.
- Produces:
  - `gitlog.ParsedCommit{SHA, AuthorName, AuthorEmail, AuthoredAt int64, Subject, ParentCount int, IsMerge bool, Files []ParsedFile}`
  - `gitlog.ParsedFile{Path, Extension string, Additions, Deletions int, IsBinary bool}`
  - `gitlog.ParseStream(r io.Reader, onCommit func(ParsedCommit) error) error`
  - `gitlog.StreamRepoLog(ctx context.Context, runner *gitexec.Runner, repoPath string, revRange string, onCommit func(ParsedCommit) error) error`
  - `gitlog.ResolveRenamePath(raw string) string`
  - `gitlog.ExtractExtension(filePath string) string`

- [ ] **Step 1: Write failing tests (unit + real temp Git repo integration test)**

Create `internal/gitlog/parser_test.go`:
```go
package gitlog

import (
	"context"
	"os"
	"path/filepath"
	"testing"

	"github.com/krl76/GitCheckCommits/internal/gitexec"
)

func TestResolveRenamePathAndExtension(t *testing.T) {
	cases := map[string]string{
		"cmd/main.go":                   "cmd/main.go",
		"old.go => new.go":              "new.go",
		"pkg/{old => new}/service.go":   "pkg/new/service.go",
		"src/{a/b => c}/index.ts":       "src/c/index.ts",
		"src/{ => sub}/file.py":         "src/sub/file.py",
		"src/{sub => }/file.py":         "src/file.py",
	}
	for in, want := range cases {
		if got := ResolveRenamePath(in); got != want {
			t.Errorf("ResolveRenamePath(%q) = %q, want %q", in, got, want)
		}
	}

	extCases := map[string]string{
		"main.go":        ".go",
		"App.TSX":        ".tsx",
		"Makefile":       "(none)",
		".gitignore":     ".gitignore",
		"dir/README":     "(none)",
	}
	for in, want := range extCases {
		if got := ExtractExtension(in); got != want {
			t.Errorf("ExtractExtension(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestStreamRepoLogRealGitRepo(t *testing.T) {
	runner := gitexec.NewRunner("")
	dir := t.TempDir()
	ctx := context.Background()

	mustGit := func(args ...string) {
		t.Helper()
		if _, err := runner.Run(ctx, dir, "", args...); err != nil {
			t.Fatalf("git %v failed: %v", args, err)
		}
	}

	mustGit("init", "-b", "main")
	mustGit("config", "user.name", "Alice")
	mustGit("config", "user.email", "alice@example.com")

	// Commit 1: text + binary file
	_ = os.WriteFile(filepath.Join(dir, "main.go"), []byte("package main\n\nfunc main() {}\n"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "logo.bin"), []byte{0x00, 0x01, 0x02, 0x00, 0xff}, 0o644)
	mustGit("add", ".")
	mustGit("commit", "-m", "initial commit")

	// Commit 2: rename file
	mustGit("mv", "main.go", "app.go")
	mustGit("commit", "-m", "rename main to app")

	// Branch + merge commit
	mustGit("checkout", "-b", "feat")
	_ = os.WriteFile(filepath.Join(dir, "feat.ts"), []byte("export const x = 1;\nexport const y = 2;\n"), 0o644)
	mustGit("add", ".")
	mustGit("commit", "-m", "add feat")

	mustGit("checkout", "main")
	_ = os.WriteFile(filepath.Join(dir, "README.md"), []byte("# Hi\n"), 0o644)
	mustGit("add", ".")
	mustGit("commit", "-m", "add readme")

	mustGit("merge", "--no-ff", "feat", "-m", "merge feat")

	var commits []ParsedCommit
	err := StreamRepoLog(ctx, runner, dir, "--all", func(c ParsedCommit) error {
		commits = append(commits, c)
		return nil
	})
	if err != nil {
		t.Fatalf("StreamRepoLog failed: %v", err)
	}
	if len(commits) != 5 {
		t.Fatalf("expected 5 commits, got %d", len(commits))
	}

	var foundMerge, foundBinary, foundRename bool
	for _, c := range commits {
		if c.IsMerge && c.ParentCount == 2 {
			foundMerge = true
		}
		for _, f := range c.Files {
			if f.Path == "logo.bin" && f.IsBinary && f.Additions == 0 && f.Deletions == 0 {
				foundBinary = true
			}
			if c.Subject == "rename main to app" && f.Path == "app.go" && f.Extension == ".go" {
				foundRename = true
			}
		}
	}
	if !foundMerge || !foundBinary || !foundRename {
		t.Fatalf("flags mismatch: merge=%v binary=%v rename=%v", foundMerge, foundBinary, foundRename)
	}
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `go test ./internal/gitlog/...`
Expected: FAIL.

- [ ] **Step 3: Implement `internal/gitlog/parser.go`**

Create `internal/gitlog/parser.go`:
```go
package gitlog

import (
	"bufio"
	"context"
	"io"
	"path"
	"strconv"
	"strings"

	"github.com/krl76/GitCheckCommits/internal/gitexec"
)

const (
	recordSep = "\x1e"
	fieldSep  = "\x1f"
	logFormat = "%x1e%H%x1f%aN%x1f%aE%x1f%at%x1f%P%x1f%s"
)

type ParsedFile struct {
	Path      string
	Extension string
	Additions int
	Deletions int
	IsBinary  bool
}

type ParsedCommit struct {
	SHA         string
	AuthorName  string
	AuthorEmail string
	AuthoredAt  int64
	Subject     string
	ParentCount int
	IsMerge     bool
	Files       []ParsedFile
}

func StreamRepoLog(ctx context.Context, runner *gitexec.Runner, repoPath string, revSpec string, onCommit func(ParsedCommit) error) error {
	args := []string{
		"log",
		revSpec,
		"--numstat",
		"-M",
		"--date=unix",
		"--format=" + logFormat,
		"--",
	}
	sc, err := runner.StartStream(ctx, repoPath, "", args...)
	if err != nil {
		return err
	}
	parseErr := ParseStream(sc.Stdout, onCommit)
	waitErr := sc.Wait()
	if parseErr != nil {
		return parseErr
	}
	// Empty repository (no commits yet) returns exit 128 with "does not have any commits yet"
	if waitErr != nil && strings.Contains(strings.ToLower(waitErr.Error()), "does not have any commits yet") {
		return nil
	}
	return waitErr
}

func ParseStream(r io.Reader, onCommit func(ParsedCommit) error) error {
	scanner := bufio.NewScanner(r)
	scanner.Buffer(make([]byte, 64*1024), 4*1024*1024)

	var current *ParsedCommit
	flush := func() error {
		if current == nil {
			return nil
		}
		err := onCommit(*current)
		current = nil
		return err
	}

	for scanner.Scan() {
		line := scanner.Text()
		if strings.HasPrefix(line, recordSep) {
			if err := flush(); err != nil {
				return err
			}
			parts := strings.Split(strings.TrimPrefix(line, recordSep), fieldSep)
			if len(parts) < 6 {
				continue
			}
			ts, _ := strconv.ParseInt(parts[3], 10, 64)
			parents := strings.Fields(parts[4])
			current = &ParsedCommit{
				SHA:         parts[0],
				AuthorName:  parts[1],
				AuthorEmail: parts[2],
				AuthoredAt:  ts,
				Subject:     parts[5],
				ParentCount: len(parents),
				IsMerge:     len(parents) > 1,
			}
			continue
		}

		if current == nil || strings.TrimSpace(line) == "" {
			continue
		}

		// Numstat line: "<add>\t<del>\t<path>"
		tabParts := strings.SplitN(line, "\t", 3)
		if len(tabParts) != 3 {
			continue
		}
		resolved := ResolveRenamePath(tabParts[2])
		pf := ParsedFile{
			Path:      resolved,
			Extension: ExtractExtension(resolved),
		}
		if tabParts[0] == "-" && tabParts[1] == "-" {
			pf.IsBinary = true
		} else {
			pf.Additions, _ = strconv.Atoi(tabParts[0])
			pf.Deletions, _ = strconv.Atoi(tabParts[1])
		}
		current.Files = append(current.Files, pf)
	}

	if err := scanner.Err(); err != nil {
		return err
	}
	return flush()
}

func ResolveRenamePath(raw string) string {
	s := strings.TrimSpace(raw)
	if !strings.Contains(s, " => ") {
		return s
	}
	// Pattern with braces: "prefix/{old => new}/suffix"
	if lBrace := strings.Index(s, "{"); lBrace != -1 {
		if rBrace := strings.Index(s[lBrace:], "}"); rBrace != -1 {
			rBrace += lBrace
			inner := s[lBrace+1 : rBrace]
			if arrow := strings.Index(inner, " => "); arrow != -1 {
				newPart := inner[arrow+4:]
				combined := s[:lBrace] + newPart + s[rBrace+1:]
				return path.Clean(strings.ReplaceAll(combined, "//", "/"))
			}
		}
	}
	// Simple pattern: "old => new"
	parts := strings.SplitN(s, " => ", 2)
	return strings.TrimSpace(parts[1])
}

func ExtractExtension(filePath string) string {
	base := path.Base(strings.ReplaceAll(filePath, "\\", "/"))
	if base == "" || base == "." || base == "/" {
		return "(none)"
	}
	if strings.HasPrefix(base, ".") && !strings.Contains(base[1:], ".") {
		return strings.ToLower(base)
	}
	ext := path.Ext(base)
	if ext == "" {
		return "(none)"
	}
	return strings.ToLower(ext)
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `go test -v ./internal/gitlog/...`
Expected: PASS.

- [ ] **Step 5: Commit**

Run:
```powershell
git add internal/gitlog
git commit -m "feat: add streaming git log numstat parser with rename and binary support"
```

---

### Task 4: SQLite Cache Store (`internal/store`)

**Files:**
- Create: `internal/store/models.go`
- Create: `internal/store/migrations.go`
- Create: `internal/store/store.go`
- Create: `internal/store/store_test.go`

**Interfaces:**
- Consumes: `modernc.org/sqlite`, `internal/gitlog.ParsedCommit`.
- Produces:
  - Domain structs: `Repository`, `CommitRecord`, `CommitFileRecord`, `AliasGroup`, `NoiseRule`, `Workspace`, `RawAuthorIdentity`
  - `store.Open(dsn string) (*Store, error)`, `(*Store).Close() error`
  - Repo CRUD: `CreateRepo`, `GetRepo`, `ListRepos`, `UpdateRepoSyncState`, `DeleteRepo`
  - Ingestion: `UpsertCommitsBatch(ctx, repoID, commits)`, `GetBranchTips(ctx, repoID)`, `ReplaceBranchCommits(ctx, repoID, branchName, headSHA, shas)`, `AppendBranchCommits(ctx, repoID, branchName, headSHA, newSHAs)`, `DeleteMissingBranches(ctx, repoID, active)`, `PruneOrphanCommits(ctx, repoID)`
  - Query helpers: `ListBranchNames(ctx, repoIDs)`, `QueryCommitsWithFiles(ctx, repoIDs, branchMode, branchName, excludeMerges, fromUnix, toUnix)`, `ListRawAuthorIdentities(ctx)`
  - Alias CRUD: `ListAliasGroups`, `SaveAliasGroup`, `DeleteAliasGroup`
  - Noise CRUD: `ListNoiseRules`, `SaveNoiseRules`, `ResetNoiseRulesToDefault`
  - Workspace CRUD: `ListWorkspaces`, `SaveWorkspace`, `DeleteWorkspace`
  - Settings: `GetSetting`, `SetSetting`

- [ ] **Step 1: Write failing tests for SQLite schema, batch writes, branch reachability, aliases, noise presets, and workspaces**

Create `internal/store/store_test.go`:
```go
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `go test ./internal/store/...`
Expected: FAIL.

- [ ] **Step 3: Implement `models.go`, `migrations.go`, and `store.go`**

Create `internal/store/models.go`:
```go
package store

type Repository struct {
	ID             int64  `json:"id"`
	Name           string `json:"name"`
	SourceType     string `json:"sourceType"` // "local" | "remote"
	SourceLocation string `json:"sourceLocation"`
	CachePath      string `json:"cachePath"`
	DefaultBranch  string `json:"defaultBranch"`
	HasToken       bool   `json:"hasToken"`
	LastSyncedAt   *int64 `json:"lastSyncedAt"`
	LastError      string `json:"lastError"`
	CreatedAt      int64  `json:"createdAt"`
}

type CommitFileRecord struct {
	FilePath  string `json:"filePath"`
	Extension string `json:"extension"`
	Additions int    `json:"additions"`
	Deletions int    `json:"deletions"`
	IsBinary  bool   `json:"isBinary"`
}

type CommitRecord struct {
	RepoID          int64              `json:"repoId"`
	RepoName        string             `json:"repoName"`
	SHA             string             `json:"sha"`
	AuthorName      string             `json:"authorName"`
	AuthorEmail     string             `json:"authorEmail"`
	AuthorEmailNorm string             `json:"authorEmailNorm"`
	AuthoredAt      int64              `json:"authoredAt"`
	Subject         string             `json:"subject"`
	ParentCount     int                `json:"parentCount"`
	IsMerge         bool               `json:"isMerge"`
	Files           []CommitFileRecord `json:"files"`
}

type AliasGroup struct {
	ID             int64    `json:"id"`
	CanonicalName  string   `json:"canonicalName"`
	CanonicalEmail string   `json:"canonicalEmail"`
	AvatarColor    string   `json:"avatarColor"`
	MemberEmails   []string `json:"memberEmails"`
}

type NoiseRule struct {
	ID       int64  `json:"id"`
	Pattern  string `json:"pattern"`
	Category string `json:"category"` // "lockfile" | "build" | "generated" | "custom"
	Enabled  bool   `json:"enabled"`
	IsPreset bool   `json:"isPreset"`
}

type Workspace struct {
	ID        int64   `json:"id"`
	Name      string  `json:"name"`
	RepoIDs   []int64 `json:"repoIds"`
	CreatedAt int64   `json:"createdAt"`
}

type RawAuthorIdentity struct {
	EmailNorm   string `json:"emailNorm"`
	LatestName  string `json:"latestName"`
	CommitCount int    `json:"commitCount"`
}
```

Create `internal/store/migrations.go`:
```go
package store

const schemaSQL = `
CREATE TABLE IF NOT EXISTS repositories (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    name             TEXT NOT NULL,
    source_type      TEXT NOT NULL CHECK (source_type IN ('local', 'remote')),
    source_location  TEXT NOT NULL UNIQUE,
    cache_path       TEXT NOT NULL,
    default_branch   TEXT NOT NULL DEFAULT '',
    has_token        INTEGER NOT NULL DEFAULT 0,
    last_synced_at   INTEGER,
    last_error       TEXT NOT NULL DEFAULT '',
    created_at       INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS branch_tips (
    repo_id          INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    branch_name      TEXT NOT NULL,
    head_sha         TEXT NOT NULL,
    PRIMARY KEY (repo_id, branch_name)
);

CREATE TABLE IF NOT EXISTS commits (
    repo_id           INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    sha               TEXT NOT NULL,
    author_name       TEXT NOT NULL,
    author_email      TEXT NOT NULL,
    author_email_norm TEXT NOT NULL,
    authored_at       INTEGER NOT NULL,
    subject           TEXT NOT NULL,
    parent_count      INTEGER NOT NULL,
    is_merge          INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (repo_id, sha)
);
CREATE INDEX IF NOT EXISTS idx_commits_repo_date ON commits(repo_id, authored_at);
CREATE INDEX IF NOT EXISTS idx_commits_email_norm ON commits(author_email_norm);

CREATE TABLE IF NOT EXISTS commit_files (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    repo_id          INTEGER NOT NULL,
    commit_sha       TEXT NOT NULL,
    file_path        TEXT NOT NULL,
    extension        TEXT NOT NULL,
    additions        INTEGER NOT NULL DEFAULT 0,
    deletions        INTEGER NOT NULL DEFAULT 0,
    is_binary        INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (repo_id, commit_sha) REFERENCES commits(repo_id, sha) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_commit_files_lookup ON commit_files(repo_id, commit_sha);

CREATE TABLE IF NOT EXISTS branch_commits (
    repo_id          INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    branch_name      TEXT NOT NULL,
    commit_sha       TEXT NOT NULL,
    PRIMARY KEY (repo_id, branch_name, commit_sha)
);
CREATE INDEX IF NOT EXISTS idx_branch_commits_sha ON branch_commits(repo_id, commit_sha);

CREATE TABLE IF NOT EXISTS alias_groups (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    canonical_name   TEXT NOT NULL,
    canonical_email  TEXT NOT NULL,
    avatar_color     TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS alias_members (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    group_id         INTEGER NOT NULL REFERENCES alias_groups(id) ON DELETE CASCADE,
    match_email_norm TEXT NOT NULL UNIQUE,
    source           TEXT NOT NULL DEFAULT 'manual'
);

CREATE TABLE IF NOT EXISTS noise_rules (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    pattern          TEXT NOT NULL UNIQUE,
    category         TEXT NOT NULL,
    enabled          INTEGER NOT NULL DEFAULT 1,
    is_preset        INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS workspaces (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    name             TEXT NOT NULL UNIQUE,
    created_at       INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS workspace_repos (
    workspace_id     INTEGER NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
    repo_id          INTEGER NOT NULL REFERENCES repositories(id) ON DELETE CASCADE,
    PRIMARY KEY (workspace_id, repo_id)
);

CREATE TABLE IF NOT EXISTS settings (
    key              TEXT PRIMARY KEY,
    value            TEXT NOT NULL
);
`

var DefaultNoisePresets = []NoiseRule{
	{Pattern: "**/package-lock.json", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "**/yarn.lock", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "**/pnpm-lock.yaml", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "**/go.sum", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "**/Cargo.lock", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "**/poetry.lock", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "**/composer.lock", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "**/Gemfile.lock", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "vendor/**", Category: "build", Enabled: true, IsPreset: true},
	{Pattern: "**/node_modules/**", Category: "build", Enabled: true, IsPreset: true},
	{Pattern: "dist/**", Category: "build", Enabled: true, IsPreset: true},
	{Pattern: "build/**", Category: "build", Enabled: true, IsPreset: true},
	{Pattern: ".next/**", Category: "build", Enabled: true, IsPreset: true},
	{Pattern: "out/**", Category: "build", Enabled: true, IsPreset: true},
	{Pattern: "**/*.min.js", Category: "generated", Enabled: true, IsPreset: true},
	{Pattern: "**/*.min.css", Category: "generated", Enabled: true, IsPreset: true},
	{Pattern: "**/*.map", Category: "generated", Enabled: true, IsPreset: true},
	{Pattern: "**/*.pb.go", Category: "generated", Enabled: true, IsPreset: true},
	{Pattern: "**/*.generated.*", Category: "generated", Enabled: true, IsPreset: true},
}
```

Create `internal/store/store.go`:
```go
package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/krl76/GitCheckCommits/internal/gitlog"
	_ "modernc.org/sqlite"
)

type Store struct {
	db *sql.DB
}

func Open(dsn string) (*Store, error) {
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(`PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;`); err != nil {
		_ = db.Close()
		return nil, err
	}
	if _, err := db.Exec(schemaSQL); err != nil {
		_ = db.Close()
		return nil, err
	}
	s := &Store{db: db}
	if err := s.seedDefaults(context.Background()); err != nil {
		_ = db.Close()
		return nil, err
	}
	return s, nil
}

func (s *Store) Close() error { return s.db.Close() }

func (s *Store) seedDefaults(ctx context.Context) error {
	var count int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM noise_rules`).Scan(&count); err != nil {
		return err
	}
	if count == 0 {
		if _, err := s.ResetNoiseRulesToDefault(ctx); err != nil {
			return err
		}
	}
	defaults := map[string]string{
		"theme":                  "dark",
		"avatars_online_enabled": "false",
		"git_binary_path":        "",
	}
	for k, v := range defaults {
		if _, err := s.db.ExecContext(ctx, `INSERT OR IGNORE INTO settings(key, value) VALUES(?, ?)`, k, v); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) CreateRepo(ctx context.Context, r Repository) (Repository, error) {
	now := time.Now().Unix()
	if r.CreatedAt == 0 {
		r.CreatedAt = now
	}
	res, err := s.db.ExecContext(ctx, `
		INSERT INTO repositories(name, source_type, source_location, cache_path, default_branch, has_token, last_synced_at, last_error, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		r.Name, r.SourceType, r.SourceLocation, r.CachePath, r.DefaultBranch, boolToInt(r.HasToken), r.LastSyncedAt, r.LastError, r.CreatedAt,
	)
	if err != nil {
		return Repository{}, err
	}
	r.ID, err = res.LastInsertId()
	return r, err
}

func (s *Store) GetRepo(ctx context.Context, id int64) (Repository, error) {
	row := s.db.QueryRowContext(ctx, `
		SELECT id, name, source_type, source_location, cache_path, default_branch, has_token, last_synced_at, last_error, created_at
		FROM repositories WHERE id = ?`, id)
	return scanRepo(row)
}

func (s *Store) ListRepos(ctx context.Context) ([]Repository, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, name, source_type, source_location, cache_path, default_branch, has_token, last_synced_at, last_error, created_at
		FROM repositories ORDER BY name COLLATE NOCASE ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Repository, 0)
	for rows.Next() {
		r, err := scanRepo(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) UpdateRepoSyncState(ctx context.Context, id int64, defaultBranch string, syncedAt *int64, lastErr string, hasToken *bool) error {
	if hasToken != nil {
		_, err := s.db.ExecContext(ctx, `
			UPDATE repositories SET default_branch = COALESCE(NULLIF(?, ''), default_branch),
			last_synced_at = COALESCE(?, last_synced_at), last_error = ?, has_token = ?
			WHERE id = ?`, defaultBranch, syncedAt, lastErr, boolToInt(*hasToken), id)
		return err
	}
	_, err := s.db.ExecContext(ctx, `
		UPDATE repositories SET default_branch = COALESCE(NULLIF(?, ''), default_branch),
		last_synced_at = COALESCE(?, last_synced_at), last_error = ?
		WHERE id = ?`, defaultBranch, syncedAt, lastErr, id)
	return err
}

func (s *Store) DeleteRepo(ctx context.Context, id int64) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM repositories WHERE id = ?`, id)
	return err
}

func (s *Store) UpsertCommitsBatch(ctx context.Context, repoID int64, commits []gitlog.ParsedCommit) error {
	if len(commits) == 0 {
		return nil
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	stmtCommit, err := tx.PrepareContext(ctx, `
		INSERT OR REPLACE INTO commits(repo_id, sha, author_name, author_email, author_email_norm, authored_at, subject, parent_count, is_merge)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
	if err != nil {
		return err
	}
	defer stmtCommit.Close()

	stmtDelFiles, err := tx.PrepareContext(ctx, `DELETE FROM commit_files WHERE repo_id = ? AND commit_sha = ?`)
	if err != nil {
		return err
	}
	defer stmtDelFiles.Close()

	stmtFile, err := tx.PrepareContext(ctx, `
		INSERT INTO commit_files(repo_id, commit_sha, file_path, extension, additions, deletions, is_binary)
		VALUES (?, ?, ?, ?, ?, ?, ?)`)
	if err != nil {
		return err
	}
	defer stmtFile.Close()

	for _, c := range commits {
		norm := strings.ToLower(strings.TrimSpace(c.AuthorEmail))
		if _, err := stmtCommit.ExecContext(ctx, repoID, c.SHA, c.AuthorName, c.AuthorEmail, norm, c.AuthoredAt, c.Subject, c.ParentCount, boolToInt(c.IsMerge)); err != nil {
			return err
		}
		if _, err := stmtDelFiles.ExecContext(ctx, repoID, c.SHA); err != nil {
			return err
		}
		for _, f := range c.Files {
			if _, err := stmtFile.ExecContext(ctx, repoID, c.SHA, f.Path, f.Extension, f.Additions, f.Deletions, boolToInt(f.IsBinary)); err != nil {
				return err
			}
		}
	}
	return tx.Commit()
}

func (s *Store) GetBranchTips(ctx context.Context, repoID int64) (map[string]string, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT branch_name, head_sha FROM branch_tips WHERE repo_id = ?`, repoID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make(map[string]string)
	for rows.Next() {
		var name, sha string
		if err := rows.Scan(&name, &sha); err != nil {
			return nil, err
		}
		out[name] = sha
	}
	return out, rows.Err()
}

func (s *Store) ReplaceBranchCommits(ctx context.Context, repoID int64, branchName string, headSHA string, shas []string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if _, err := tx.ExecContext(ctx, `DELETE FROM branch_commits WHERE repo_id = ? AND branch_name = ?`, repoID, branchName); err != nil {
		return err
	}
	stmt, err := tx.PrepareContext(ctx, `INSERT OR IGNORE INTO branch_commits(repo_id, branch_name, commit_sha) VALUES (?, ?, ?)`)
	if err != nil {
		return err
	}
	defer stmt.Close()
	for _, sha := range shas {
		if _, err := stmt.ExecContext(ctx, repoID, branchName, sha); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, `INSERT OR REPLACE INTO branch_tips(repo_id, branch_name, head_sha) VALUES (?, ?, ?)`, repoID, branchName, headSHA); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) AppendBranchCommits(ctx context.Context, repoID int64, branchName string, headSHA string, newSHAs []string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	stmt, err := tx.PrepareContext(ctx, `INSERT OR IGNORE INTO branch_commits(repo_id, branch_name, commit_sha) VALUES (?, ?, ?)`)
	if err != nil {
		return err
	}
	defer stmt.Close()
	for _, sha := range newSHAs {
		if _, err := stmt.ExecContext(ctx, repoID, branchName, sha); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, `INSERT OR REPLACE INTO branch_tips(repo_id, branch_name, head_sha) VALUES (?, ?, ?)`, repoID, branchName, headSHA); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) DeleteMissingBranches(ctx context.Context, repoID int64, active map[string]bool) error {
	existing, err := s.GetBranchTips(ctx, repoID)
	if err != nil {
		return err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for name := range existing {
		if !active[name] {
			if _, err := tx.ExecContext(ctx, `DELETE FROM branch_commits WHERE repo_id = ? AND branch_name = ?`, repoID, name); err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx, `DELETE FROM branch_tips WHERE repo_id = ? AND branch_name = ?`, repoID, name); err != nil {
				return err
			}
		}
	}
	return tx.Commit()
}

func (s *Store) PruneOrphanCommits(ctx context.Context, repoID int64) error {
	_, err := s.db.ExecContext(ctx, `
		DELETE FROM commits
		WHERE repo_id = ?
		  AND NOT EXISTS (
		    SELECT 1 FROM branch_commits bc
		    WHERE bc.repo_id = commits.repo_id AND bc.commit_sha = commits.sha
		  )`, repoID)
	return err
}

func (s *Store) ListBranchNames(ctx context.Context, repoIDs []int64) ([]string, error) {
	if len(repoIDs) == 0 {
		return []string{}, nil
	}
	ph, args := int64Placeholders(repoIDs)
	rows, err := s.db.QueryContext(ctx, fmt.Sprintf(`
		SELECT DISTINCT branch_name FROM branch_tips WHERE repo_id IN (%s) ORDER BY branch_name ASC`, ph), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]string, 0)
	for rows.Next() {
		var b string
		if err := rows.Scan(&b); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

func (s *Store) QueryCommitsWithFiles(
	ctx context.Context,
	repoIDs []int64,
	branchMode string,
	branchName string,
	excludeMerges bool,
	fromUnix *int64,
	toUnix *int64,
) ([]CommitRecord, error) {
	if len(repoIDs) == 0 {
		return []CommitRecord{}, nil
	}
	ph, args := int64Placeholders(repoIDs)
	var qb strings.Builder
	qb.WriteString(`
		SELECT DISTINCT c.repo_id, r.name, c.sha, c.author_name, c.author_email, c.author_email_norm,
		       c.authored_at, c.subject, c.parent_count, c.is_merge
		FROM commits c
		JOIN repositories r ON r.id = c.repo_id `)

	switch branchMode {
	case "default":
		qb.WriteString(`JOIN branch_commits bc ON bc.repo_id = c.repo_id AND bc.commit_sha = c.sha AND bc.branch_name = r.default_branch `)
	case "specific":
		qb.WriteString(`JOIN branch_commits bc ON bc.repo_id = c.repo_id AND bc.commit_sha = c.sha AND bc.branch_name = ? `)
		args = append([]any{branchName}, args...)
	}

	qb.WriteString(fmt.Sprintf(`WHERE c.repo_id IN (%s) `, ph))
	if excludeMerges {
		qb.WriteString(`AND c.is_merge = 0 `)
	}
	if fromUnix != nil {
		qb.WriteString(`AND c.authored_at >= ? `)
		args = append(args, *fromUnix)
	}
	if toUnix != nil {
		qb.WriteString(`AND c.authored_at <= ? `)
		args = append(args, *toUnix)
	}
	qb.WriteString(`ORDER BY c.authored_at ASC`)

	// Fix parameter order when branchMode == "specific" (branchName came before repoIDs in JOIN)
	rows, err := s.db.QueryContext(ctx, qb.String(), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	commits := make([]CommitRecord, 0)
	type key struct {
		repoID int64
		sha    string
	}
	index := make(map[key]int)
	for rows.Next() {
		var c CommitRecord
		var isMerge int
		if err := rows.Scan(&c.RepoID, &c.RepoName, &c.SHA, &c.AuthorName, &c.AuthorEmail, &c.AuthorEmailNorm, &c.AuthoredAt, &c.Subject, &c.ParentCount, &isMerge); err != nil {
			return nil, err
		}
		c.IsMerge = isMerge == 1
		index[key{c.RepoID, c.SHA}] = len(commits)
		commits = append(commits, c)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(commits) == 0 {
		return commits, nil
	}

	ph2, fargs := int64Placeholders(repoIDs)
	frows, err := s.db.QueryContext(ctx, fmt.Sprintf(`
		SELECT repo_id, commit_sha, file_path, extension, additions, deletions, is_binary
		FROM commit_files WHERE repo_id IN (%s)`, ph2), fargs...)
	if err != nil {
		return nil, err
	}
	defer frows.Close()
	for frows.Next() {
		var repoID int64
		var sha string
		var f CommitFileRecord
		var isBin int
		if err := frows.Scan(&repoID, &sha, &f.FilePath, &f.Extension, &f.Additions, &f.Deletions, &isBin); err != nil {
			return nil, err
		}
		f.IsBinary = isBin == 1
		if idx, ok := index[key{repoID, sha}]; ok {
			commits[idx].Files = append(commits[idx].Files, f)
		}
	}
	return commits, frows.Err()
}

func (s *Store) ListRawAuthorIdentities(ctx context.Context) ([]RawAuthorIdentity, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT author_email_norm,
		       (SELECT c2.author_name FROM commits c2 WHERE c2.author_email_norm = c.author_email_norm ORDER BY c2.authored_at DESC LIMIT 1) AS latest_name,
		       COUNT(*) AS cnt
		FROM commits c
		GROUP BY author_email_norm
		ORDER BY cnt DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]RawAuthorIdentity, 0)
	for rows.Next() {
		var r RawAuthorIdentity
		if err := rows.Scan(&r.EmailNorm, &r.LatestName, &r.CommitCount); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) ListAliasGroups(ctx context.Context) ([]AliasGroup, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, canonical_name, canonical_email, avatar_color FROM alias_groups ORDER BY canonical_name COLLATE NOCASE ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	groups := make([]AliasGroup, 0)
	byID := make(map[int64]int)
	for rows.Next() {
		var g AliasGroup
		if err := rows.Scan(&g.ID, &g.CanonicalName, &g.CanonicalEmail, &g.AvatarColor); err != nil {
			return nil, err
		}
		g.MemberEmails = []string{}
		byID[g.ID] = len(groups)
		groups = append(groups, g)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	mrows, err := s.db.QueryContext(ctx, `SELECT group_id, match_email_norm FROM alias_members ORDER BY match_email_norm ASC`)
	if err != nil {
		return nil, err
	}
	defer mrows.Close()
	for mrows.Next() {
		var gid int64
		var email string
		if err := mrows.Scan(&gid, &email); err != nil {
			return nil, err
		}
		if idx, ok := byID[gid]; ok {
			groups[idx].MemberEmails = append(groups[idx].MemberEmails, email)
		}
	}
	return groups, mrows.Err()
}

func (s *Store) SaveAliasGroup(ctx context.Context, g AliasGroup, source string) (AliasGroup, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return AliasGroup{}, err
	}
	defer tx.Rollback()

	if g.ID == 0 {
		res, err := tx.ExecContext(ctx, `INSERT INTO alias_groups(canonical_name, canonical_email, avatar_color) VALUES (?, ?, ?)`,
			g.CanonicalName, strings.ToLower(strings.TrimSpace(g.CanonicalEmail)), g.AvatarColor)
		if err != nil {
			return AliasGroup{}, err
		}
		g.ID, err = res.LastInsertId()
		if err != nil {
			return AliasGroup{}, err
		}
	} else {
		if _, err := tx.ExecContext(ctx, `UPDATE alias_groups SET canonical_name = ?, canonical_email = ?, avatar_color = ? WHERE id = ?`,
			g.CanonicalName, strings.ToLower(strings.TrimSpace(g.CanonicalEmail)), g.AvatarColor, g.ID); err != nil {
			return AliasGroup{}, err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM alias_members WHERE group_id = ?`, g.ID); err != nil {
			return AliasGroup{}, err
		}
	}

	seen := make(map[string]bool)
	cleaned := make([]string, 0, len(g.MemberEmails))
	for _, m := range g.MemberEmails {
		norm := strings.ToLower(strings.TrimSpace(m))
		if norm == "" || seen[norm] {
			continue
		}
		seen[norm] = true
		cleaned = append(cleaned, norm)
		if _, err := tx.ExecContext(ctx, `INSERT OR REPLACE INTO alias_members(group_id, match_email_norm, source) VALUES (?, ?, ?)`, g.ID, norm, source); err != nil {
			return AliasGroup{}, err
		}
	}
	g.MemberEmails = cleaned
	return g, tx.Commit()
}

func (s *Store) DeleteAliasGroup(ctx context.Context, id int64) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM alias_groups WHERE id = ?`, id)
	return err
}

func (s *Store) ListNoiseRules(ctx context.Context) ([]NoiseRule, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, pattern, category, enabled, is_preset FROM noise_rules ORDER BY is_preset DESC, category ASC, pattern ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]NoiseRule, 0)
	for rows.Next() {
		var r NoiseRule
		var enabled, preset int
		if err := rows.Scan(&r.ID, &r.Pattern, &r.Category, &enabled, &preset); err != nil {
			return nil, err
		}
		r.Enabled = enabled == 1
		r.IsPreset = preset == 1
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) SaveNoiseRules(ctx context.Context, rules []NoiseRule) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `DELETE FROM noise_rules`); err != nil {
		return err
	}
	for _, r := range rules {
		p := strings.TrimSpace(r.Pattern)
		if p == "" {
			continue
		}
		cat := r.Category
		if cat == "" {
			cat = "custom"
		}
		if _, err := tx.ExecContext(ctx, `INSERT OR REPLACE INTO noise_rules(pattern, category, enabled, is_preset) VALUES (?, ?, ?, ?)`,
			p, cat, boolToInt(r.Enabled), boolToInt(r.IsPreset)); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (s *Store) ResetNoiseRulesToDefault(ctx context.Context) ([]NoiseRule, error) {
	if err := s.SaveNoiseRules(ctx, DefaultNoisePresets); err != nil {
		return nil, err
	}
	return s.ListNoiseRules(ctx)
}

func (s *Store) ListWorkspaces(ctx context.Context) ([]Workspace, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, name, created_at FROM workspaces ORDER BY name COLLATE NOCASE ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Workspace, 0)
	byID := make(map[int64]int)
	for rows.Next() {
		var w Workspace
		if err := rows.Scan(&w.ID, &w.Name, &w.CreatedAt); err != nil {
			return nil, err
		}
		w.RepoIDs = []int64{}
		byID[w.ID] = len(out)
		out = append(out, w)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rrows, err := s.db.QueryContext(ctx, `SELECT workspace_id, repo_id FROM workspace_repos ORDER BY repo_id ASC`)
	if err != nil {
		return nil, err
	}
	defer rrows.Close()
	for rrows.Next() {
		var wid, rid int64
		if err := rrows.Scan(&wid, &rid); err != nil {
			return nil, err
		}
		if idx, ok := byID[wid]; ok {
			out[idx].RepoIDs = append(out[idx].RepoIDs, rid)
		}
	}
	return out, rrows.Err()
}

func (s *Store) SaveWorkspace(ctx context.Context, w Workspace) (Workspace, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Workspace{}, err
	}
	defer tx.Rollback()

	if w.ID == 0 {
		w.CreatedAt = time.Now().Unix()
		res, err := tx.ExecContext(ctx, `INSERT INTO workspaces(name, created_at) VALUES (?, ?)`, strings.TrimSpace(w.Name), w.CreatedAt)
		if err != nil {
			return Workspace{}, err
		}
		w.ID, err = res.LastInsertId()
		if err != nil {
			return Workspace{}, err
		}
	} else {
		if _, err := tx.ExecContext(ctx, `UPDATE workspaces SET name = ? WHERE id = ?`, strings.TrimSpace(w.Name), w.ID); err != nil {
			return Workspace{}, err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM workspace_repos WHERE workspace_id = ?`, w.ID); err != nil {
			return Workspace{}, err
		}
	}
	for _, rid := range w.RepoIDs {
		if _, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO workspace_repos(workspace_id, repo_id) VALUES (?, ?)`, w.ID, rid); err != nil {
			return Workspace{}, err
		}
	}
	return w, tx.Commit()
}

func (s *Store) DeleteWorkspace(ctx context.Context, id int64) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM workspaces WHERE id = ?`, id)
	return err
}

func (s *Store) GetSetting(ctx context.Context, key string) (string, error) {
	var v string
	err := s.db.QueryRowContext(ctx, `SELECT value FROM settings WHERE key = ?`, key).Scan(&v)
	if err == sql.ErrNoRows {
		return "", nil
	}
	return v, err
}

func (s *Store) SetSetting(ctx context.Context, key, value string) error {
	_, err := s.db.ExecContext(ctx, `INSERT OR REPLACE INTO settings(key, value) VALUES (?, ?)`, key, value)
	return err
}

type rowScanner interface {
	Scan(dest ...any) error
}

func scanRepo(r rowScanner) (Repository, error) {
	var repo Repository
	var hasTok int
	var synced sql.NullInt64
	if err := r.Scan(&repo.ID, &repo.Name, &repo.SourceType, &repo.SourceLocation, &repo.CachePath, &repo.DefaultBranch, &hasTok, &synced, &repo.LastError, &repo.CreatedAt); err != nil {
		return Repository{}, err
	}
	repo.HasToken = hasTok == 1
	if synced.Valid {
		v := synced.Int64
		repo.LastSyncedAt = &v
	}
	return repo, nil
}

func boolToInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func int64Placeholders(ids []int64) (string, []any) {
	ph := make([]string, len(ids))
	args := make([]any, len(ids))
	for i, id := range ids {
		ph[i] = "?"
		args[i] = id
	}
	return strings.Join(ph, ","), args
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `go test -v ./internal/store/...`
Expected: PASS.

- [ ] **Step 5: Commit**

Run:
```powershell
git add internal/store
git commit -m "feat: add SQLite cache store with migrations, batch ingestion, aliases, noise presets, and workspaces"
```

---

### Task 5: Repository Manager & Incremental Sync (`internal/repo`)

**Files:**
- Create: `internal/repo/manager.go`
- Create: `internal/repo/manager_test.go`

**Interfaces:**
- Consumes: `internal/gitexec.Runner`, `internal/gitlog`, `internal/keyring.TokenStore`, `internal/store.Store`.
- Produces:
  - `repo.SyncProgress{RepoID int64, Stage string, ProcessedCommits int, Message string}`
  - `repo.Manager`: `NewManager(st *store.Store, runner *gitexec.Runner, tokens keyring.TokenStore, cacheRoot string, onProgress func(SyncProgress)) *Manager`
  - `AddLocal(ctx, path, name) (store.Repository, error)`
  - `AddRemote(ctx, rawURL, name, token) (store.Repository, error)`
  - `Remove(ctx, repoID) error`
  - `Sync(ctx, repoID) error`
  - `Cancel(repoID)`
  - `ReadMailmap(ctx, repoID) (string, error)`

- [ ] **Step 1: Write failing integration tests (local repo, bare remote clone, incremental sync, force-push rewrite, detached HEAD)**

Create `internal/repo/manager_test.go`:
```go
package repo

import (
	"context"
	"os"
	"path/filepath"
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
	mustGit("commit", "-m", "c1")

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
	mustGit("commit", "-m", "c2")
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
	mustGit("commit", "-m", "c2-rewritten")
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `go test ./internal/repo/...`
Expected: FAIL.

- [ ] **Step 3: Implement `internal/repo/manager.go`**

Create `internal/repo/manager.go`:
```go
package repo

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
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

type SyncProgress struct {
	RepoID           int64  `json:"repoId"`
	Stage            string `json:"stage"` // "cloning"|"fetching"|"indexing"|"done"|"error"|"cancelled"
	ProcessedCommits int    `json:"processedCommits"`
	Message          string `json:"message"`
}

type Manager struct {
	store      *store.Store
	runner     *gitexec.Runner
	tokens     keyring.TokenStore
	cacheRoot  string
	onProgress func(SyncProgress)

	mu      sync.Mutex
	cancels map[int64]context.CancelFunc
}

func NewManager(st *store.Store, runner *gitexec.Runner, tokens keyring.TokenStore, cacheRoot string, onProgress func(SyncProgress)) *Manager {
	return &Manager{
		store:      st,
		runner:     runner,
		tokens:     tokens,
		cacheRoot:  cacheRoot,
		onProgress: onProgress,
		cancels:    make(map[int64]context.CancelFunc),
	}
}

func (m *Manager) emit(p SyncProgress) {
	if m.onProgress != nil {
		m.onProgress(p)
	}
}

func (m *Manager) AddLocal(ctx context.Context, path string, name string) (store.Repository, error) {
	abs, err := filepath.Abs(strings.TrimSpace(path))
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
	return m.store.CreateRepo(ctx, store.Repository{
		Name:           name,
		SourceType:     "local",
		SourceLocation: abs,
		CachePath:      abs,
		DefaultBranch:  defBranch,
	})
}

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

	repo, err := m.store.CreateRepo(ctx, store.Repository{
		Name:           name,
		SourceType:     "remote",
		SourceLocation: sanitized,
		CachePath:      cachePath,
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

func (m *Manager) Remove(ctx context.Context, repoID int64) error {
	m.Cancel(repoID)
	r, err := m.store.GetRepo(ctx, repoID)
	if err != nil {
		return err
	}
	_ = m.tokens.Delete(repoID)
	if err := m.store.DeleteRepo(ctx, repoID); err != nil {
		return err
	}
	// Strictly delete bare cache ONLY for remote repositories; never touch user's local folders.
	if r.SourceType == "remote" && r.CachePath != "" && strings.HasPrefix(filepath.Clean(r.CachePath), filepath.Clean(m.cacheRoot)) {
		_ = os.RemoveAll(r.CachePath)
	}
	return nil
}

func (m *Manager) Cancel(repoID int64) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if cancel, ok := m.cancels[repoID]; ok {
		cancel()
		delete(m.cancels, repoID)
	}
}

func (m *Manager) Sync(parentCtx context.Context, repoID int64) error {
	r, err := m.store.GetRepo(parentCtx, repoID)
	if err != nil {
		return err
	}

	ctx, cancel := context.WithCancel(parentCtx)
	m.mu.Lock()
	if prev, ok := m.cancels[repoID]; ok {
		prev()
	}
	m.cancels[repoID] = cancel
	m.mu.Unlock()
	defer func() {
		m.mu.Lock()
		delete(m.cancels, repoID)
		m.mu.Unlock()
		cancel()
	}()

	var token string
	if r.SourceType == "remote" && r.HasToken {
		if t, err := m.tokens.Get(repoID); err == nil {
			token = t
		}
	}

	if r.SourceType == "remote" {
		if _, statErr := os.Stat(r.CachePath); os.IsNotExist(statErr) {
			m.emit(SyncProgress{RepoID: repoID, Stage: "cloning", Message: "Cloning bare repository..."})
			if _, err := m.runner.Run(ctx, "", token, "clone", "--bare", "--", r.SourceLocation, r.CachePath); err != nil {
				return m.failSync(parentCtx, repoID, ctx, err)
			}
		} else {
			m.emit(SyncProgress{RepoID: repoID, Stage: "fetching", Message: "Fetching updates..."})
			if _, err := m.runner.Run(ctx, r.CachePath, token, "fetch", "origin", "+refs/heads/*:refs/heads/*", "--prune"); err != nil {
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
			if _, err := m.runner.Run(ctx, r.CachePath, "", "merge-base", "--is-ancestor", oldSHA, newSHA); err == nil {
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

	now := time.Now().Unix()
	if err := m.store.UpdateRepoSyncState(ctx, repoID, defBranch, &now, "", nil); err != nil {
		return err
	}
	m.emit(SyncProgress{RepoID: repoID, Stage: "done", ProcessedCommits: totalIndexed, Message: "Sync complete"})
	return nil
}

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

func deriveNameFromURL(u string) string {
	cleaned := strings.TrimSuffix(strings.TrimRight(u, "/"), ".git")
	if idx := strings.LastIndexAny(cleaned, "/:"); idx != -1 && idx < len(cleaned)-1 {
		return cleaned[idx+1:]
	}
	return cleaned
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `go test -v ./internal/repo/...`
Expected: PASS.

- [ ] **Step 5: Commit**

Run:
```powershell
git add internal/repo
git commit -m "feat: add repository manager with local/remote bare cache and incremental sync"
```

---

### Task 6: Identity / Alias Engine (`internal/identity`) & Dynamic Noise Filter (`internal/filter`)

**Files:**
- Create: `internal/identity/identity.go`
- Create: `internal/identity/identity_test.go`
- Create: `internal/filter/noise.go`
- Create: `internal/filter/noise_test.go`

**Interfaces:**
- Consumes: `internal/store` (`AliasGroup`, `NoiseRule`, `RawAuthorIdentity`), `github.com/bmatcuk/doublestar/v4`.
- Produces:
  - `identity.ResolvedAuthor{Key, DisplayName, PrimaryEmail, AvatarColor string, GroupID int64}`
  - `identity.Resolver`: `NewResolver(groups []store.AliasGroup) *Resolver`, `Resolve(emailNorm, fallbackName string) ResolvedAuthor`
  - `identity.ParseMailmap(content string) []MailmapEntry`
  - `identity.SuggestDuplicates(identities []store.RawAuthorIdentity, groups []store.AliasGroup) []DuplicateSuggestion`
  - `filter.Matcher`: `NewMatcher(rules []store.NoiseRule) *Matcher`, `IsNoisy(filePath string) bool`

- [ ] **Step 1: Write failing unit tests for `identity` and `filter`**

Create `internal/identity/identity_test.go`:
```go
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

	res := NewResolver([]store.AliasGroup{
		{ID: 7, CanonicalName: "krl76", CanonicalEmail: "krl76@gmail.com", MemberEmails: []string{"krl76@gmail.com", "12345+krl76@users.noreply.github.com"}},
	})
	a1 := res.Resolve("12345+krl76@users.noreply.github.com", "Kirill")
	a2 := res.Resolve("krl76@gmail.com", "krl76")
	if a1.Key != a2.Key || a1.DisplayName != "krl76" || a1.GroupID != 7 {
		t.Fatalf("expected merged identity, got a1=%+v a2=%+v", a1, a2)
	}
}
```

Create `internal/filter/noise_test.go`:
```go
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
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `go test ./internal/identity/... ./internal/filter/...`
Expected: FAIL.

- [ ] **Step 3: Implement `internal/identity/identity.go` and `internal/filter/noise.go`**

Create `internal/identity/identity.go`:
```go
package identity

import (
	"fmt"
	"hash/fnv"
	"regexp"
	"strings"

	"github.com/krl76/GitCheckCommits/internal/store"
)

var palette = []string{
	"#1f6feb", "#238636", "#8957e5", "#d29922",
	"#db61a2", "#39c5cf", "#f78166", "#58a6ff",
}

type ResolvedAuthor struct {
	Key          string `json:"key"`
	DisplayName  string `json:"displayName"`
	PrimaryEmail string `json:"primaryEmail"`
	AvatarColor  string `json:"avatarColor"`
	GroupID      int64  `json:"groupId"`
}

type MailmapEntry struct {
	ProperName  string
	ProperEmail string
	CommitEmail string
}

type DuplicateSuggestion struct {
	Reason        string   `json:"reason"`
	SuggestedName string   `json:"suggestedName"`
	Emails        []string `json:"emails"`
}

type Resolver struct {
	byEmail map[string]ResolvedAuthor
}

func NewResolver(groups []store.AliasGroup) *Resolver {
	r := &Resolver{byEmail: make(map[string]ResolvedAuthor)}
	for _, g := range groups {
		color := g.AvatarColor
		if color == "" {
			color = ColorForKey(g.CanonicalEmail)
		}
		ra := ResolvedAuthor{
			Key:          fmt.Sprintf("group:%d", g.ID),
			DisplayName:  g.CanonicalName,
			PrimaryEmail: strings.ToLower(strings.TrimSpace(g.CanonicalEmail)),
			AvatarColor:  color,
			GroupID:      g.ID,
		}
		for _, m := range g.MemberEmails {
			r.byEmail[strings.ToLower(strings.TrimSpace(m))] = ra
		}
	}
	return r
}

func (r *Resolver) Resolve(emailNorm, fallbackName string) ResolvedAuthor {
	norm := strings.ToLower(strings.TrimSpace(emailNorm))
	if ra, ok := r.byEmail[norm]; ok {
		return ra
	}
	name := strings.TrimSpace(fallbackName)
	if name == "" {
		name = norm
	}
	return ResolvedAuthor{
		Key:          "email:" + norm,
		DisplayName:  name,
		PrimaryEmail: norm,
		AvatarColor:  ColorForKey(norm),
		GroupID:      0,
	}
}

func ColorForKey(key string) string {
	h := fnv.New32a()
	_, _ = h.Write([]byte(key))
	return palette[int(h.Sum32())%len(palette)]
}

var mailmapEmailRe = regexp.MustCompile(`<([^>]+)>`)

func ParseMailmap(content string) []MailmapEntry {
	var out []MailmapEntry
	for _, rawLine := range strings.Split(content, "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		matches := mailmapEmailRe.FindAllStringSubmatchIndex(line, -1)
		if len(matches) < 2 {
			continue
		}
		properEmail := strings.ToLower(strings.TrimSpace(line[matches[0][2]:matches[0][3]]))
		commitEmail := strings.ToLower(strings.TrimSpace(line[matches[len(matches)-1][2]:matches[len(matches)-1][3]]))
		properName := strings.TrimSpace(line[:matches[0][0]])
		if properName == "" {
			properName = properEmail
		}
		out = append(out, MailmapEntry{
			ProperName:  properName,
			ProperEmail: properEmail,
			CommitEmail: commitEmail,
		})
	}
	return out
}

func SuggestDuplicates(identities []store.RawAuthorIdentity, groups []store.AliasGroup) []DuplicateSuggestion {
	grouped := make(map[string]bool)
	for _, g := range groups {
		for _, m := range g.MemberEmails {
			grouped[strings.ToLower(strings.TrimSpace(m))] = true
		}
	}

	ungrouped := make([]store.RawAuthorIdentity, 0)
	for _, id := range identities {
		if !grouped[id.EmailNorm] {
			ungrouped = append(ungrouped, id)
		}
	}

	byName := make(map[string][]store.RawAuthorIdentity)
	byHandle := make(map[string][]store.RawAuthorIdentity)
	for _, id := range ungrouped {
		nameKey := strings.ToLower(strings.TrimSpace(id.LatestName))
		if nameKey != "" {
			byName[nameKey] = append(byName[nameKey], id)
		}
		handle := extractHandle(id.EmailNorm)
		if handle != "" {
			byHandle[handle] = append(byHandle[handle], id)
		}
	}

	seenPair := make(map[string]bool)
	var suggestions []DuplicateSuggestion

	addGroup := func(list []store.RawAuthorIdentity, reason string) {
		if len(list) < 2 {
			return
		}
		emails := make([]string, 0, len(list))
		for _, item := range list {
			emails = append(emails, item.EmailNorm)
		}
		key := strings.Join(emails, "|")
		if seenPair[key] {
			return
		}
		seenPair[key] = true
		suggestions = append(suggestions, DuplicateSuggestion{
			Reason:        reason,
			SuggestedName: list[0].LatestName,
			Emails:        emails,
		})
	}

	for _, list := range byName {
		addGroup(list, "Matching author name")
	}
	for _, list := range byHandle {
		addGroup(list, "Matching email / GitHub noreply handle")
	}
	return suggestions
}

func extractHandle(email string) string {
	at := strings.Index(email, "@")
	if at <= 0 {
		return ""
	}
	local := email[:at]
	domain := email[at+1:]
	if domain == "users.noreply.github.com" {
		if plus := strings.Index(local, "+"); plus != -1 {
			local = local[plus+1:]
		}
	}
	return strings.ToLower(strings.TrimSpace(local))
}
```

Create `internal/filter/noise.go`:
```go
package filter

import (
	"strings"

	"github.com/bmatcuk/doublestar/v4"
	"github.com/krl76/GitCheckCommits/internal/store"
)

type Matcher struct {
	patterns []string
}

func NewMatcher(rules []store.NoiseRule) *Matcher {
	patterns := make([]string, 0, len(rules))
	for _, r := range rules {
		if !r.Enabled {
			continue
		}
		p := strings.TrimSpace(r.Pattern)
		if p != "" {
			patterns = append(patterns, p)
		}
	}
	return &Matcher{patterns: patterns}
}

func (m *Matcher) IsNoisy(filePath string) bool {
	if m == nil || len(m.patterns) == 0 {
		return false
	}
	normalized := strings.TrimPrefix(strings.ReplaceAll(filePath, "\\", "/"), "./")
	for _, pat := range m.patterns {
		matched, err := doublestar.PathMatch(pat, normalized)
		if err == nil && matched {
			return true
		}
	}
	return false
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `go test -v ./internal/identity/... ./internal/filter/...`
Expected: PASS.

- [ ] **Step 5: Commit**

Run:
```powershell
git add internal/identity internal/filter
git commit -m "feat: add identity alias resolver, mailmap parser, duplicate suggestions, and glob noise filter"
```

---

### Task 7: Analytics & Drill-Down Engine (`internal/analytics`)

**Files:**
- Create: `internal/analytics/types.go`
- Create: `internal/analytics/engine.go`
- Create: `internal/analytics/engine_test.go`

**Interfaces:**
- Consumes: `internal/store`, `internal/identity`, `internal/filter`.
- Produces:
  - `analytics.AnalyticsQuery`, `analytics.DashboardResponse`, `analytics.ContributorSummary`, `analytics.TimeBucket`, `analytics.RepoContribution`
  - `analytics.ContributorDetailQuery`, `analytics.ContributorDetailResponse`, `analytics.CommitDetail`, `analytics.PathStat`, `analytics.LanguageStat`
  - `analytics.Engine`: `NewEngine(st *store.Store) *Engine`, `GetDashboard(ctx, AnalyticsQuery) (DashboardResponse, error)`, `GetContributorDetail(ctx, ContributorDetailQuery) (ContributorDetailResponse, error)`

- [ ] **Step 1: Write failing tests covering GitHub Contributors parity, SharedMaxY, dynamic noise filter, aliases, multi-repo, and drill-down**

Create `internal/analytics/engine_test.go`:
```go
package analytics

import (
	"context"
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `go test ./internal/analytics/...`
Expected: FAIL.

- [ ] **Step 3: Implement `internal/analytics/types.go` and `internal/analytics/engine.go`**

Create `internal/analytics/types.go`:
```go
package analytics

type AnalyticsQuery struct {
	RepoIDs              []int64 `json:"repoIds"`
	BranchMode           string  `json:"branchMode"` // "default" | "all" | "specific"
	BranchName           string  `json:"branchName"`
	ExcludeMerges        bool    `json:"excludeMerges"`
	FromUnix             *int64  `json:"fromUnix"`
	ToUnix               *int64  `json:"toUnix"`
	Metric               string  `json:"metric"`      // "commits" | "additions" | "deletions"
	Granularity          string  `json:"granularity"` // "auto" | "day" | "week" | "month"
	NoiseFilterEnabled   bool    `json:"noiseFilterEnabled"`
	HideNoiseOnlyCommits bool    `json:"hideNoiseOnlyCommits"`
	SearchAuthor         string  `json:"searchAuthor"`
}

type TimeBucket struct {
	Timestamp int64 `json:"timestamp"`
	Commits   int   `json:"commits"`
	Additions int   `json:"additions"`
	Deletions int   `json:"deletions"`
}

type RepoContribution struct {
	RepoID    int64  `json:"repoId"`
	RepoName  string `json:"repoName"`
	Commits   int    `json:"commits"`
	Additions int    `json:"additions"`
	Deletions int    `json:"deletions"`
}

type ContributorSummary struct {
	Key           string             `json:"key"`
	GroupID       int64              `json:"groupId"`
	Rank          int                `json:"rank"`
	DisplayName   string             `json:"displayName"`
	PrimaryEmail  string             `json:"primaryEmail"`
	AvatarColor   string             `json:"avatarColor"`
	Commits       int                `json:"commits"`
	Additions     int                `json:"additions"`
	Deletions     int                `json:"deletions"`
	Series        []int              `json:"series"` // aligned 1:1 with DashboardResponse.WindowBuckets
	RepoBreakdown []RepoContribution `json:"repoBreakdown"`
}

type NoiseImpactSummary struct {
	ExcludedFiles     int `json:"excludedFiles"`
	ExcludedAdditions int `json:"excludedAdditions"`
	ExcludedDeletions int `json:"excludedDeletions"`
	ActiveRulesCount  int `json:"activeRulesCount"`
}

type DashboardResponse struct {
	ResolvedGranularity string               `json:"resolvedGranularity"`
	MinTimestamp        int64                `json:"minTimestamp"`
	MaxTimestamp        int64                `json:"maxTimestamp"`
	WindowStart         int64                `json:"windowStart"`
	WindowEnd           int64                `json:"windowEnd"`
	TotalCommits        int                  `json:"totalCommits"`
	TotalAdditions      int                  `json:"totalAdditions"`
	TotalDeletions      int                  `json:"totalDeletions"`
	FullTimeline        []TimeBucket         `json:"fullTimeline"`
	WindowBuckets       []TimeBucket         `json:"windowBuckets"`
	SharedMaxY          int                  `json:"sharedMaxY"`
	Contributors        []ContributorSummary `json:"contributors"`
	NoiseImpact         NoiseImpactSummary   `json:"noiseImpact"`
}

type ContributorDetailQuery struct {
	AnalyticsQuery
	AuthorKey  string `json:"authorKey"`
	SearchText string `json:"searchText"`
}

type CommitFileDetail struct {
	FilePath  string `json:"filePath"`
	Extension string `json:"extension"`
	Additions int    `json:"additions"`
	Deletions int    `json:"deletions"`
	IsBinary  bool   `json:"isBinary"`
	IsNoisy   bool   `json:"isNoisy"`
}

type CommitDetail struct {
	RepoID     int64              `json:"repoId"`
	RepoName   string             `json:"repoName"`
	SHA        string             `json:"sha"`
	ShortSHA   string             `json:"shortSha"`
	AuthoredAt int64              `json:"authoredAt"`
	Subject    string             `json:"subject"`
	IsMerge    bool               `json:"isMerge"`
	Additions  int                `json:"additions"`
	Deletions  int                `json:"deletions"`
	Files      []CommitFileDetail `json:"files"`
}

type PathStat struct {
	Path      string `json:"path"`
	Commits   int    `json:"commits"`
	Additions int    `json:"additions"`
	Deletions int    `json:"deletions"`
}

type LanguageStat struct {
	Extension  string  `json:"extension"`
	Language   string  `json:"language"`
	Commits    int     `json:"commits"`
	Additions  int     `json:"additions"`
	Deletions  int     `json:"deletions"`
	Percentage float64 `json:"percentage"`
}

type ContributorDetailResponse struct {
	Summary        ContributorSummary `json:"summary"`
	Commits        []CommitDetail     `json:"commits"`
	TopDirectories []PathStat         `json:"topDirectories"`
	TopFiles       []PathStat         `json:"topFiles"`
	Languages      []LanguageStat     `json:"languages"`
}
```

Create `internal/analytics/engine.go`:
```go
package analytics

import (
	"context"
	"math"
	"path"
	"sort"
	"strings"
	"time"

	"github.com/krl76/GitCheckCommits/internal/filter"
	"github.com/krl76/GitCheckCommits/internal/identity"
	"github.com/krl76/GitCheckCommits/internal/store"
)

type Engine struct {
	store *store.Store
}

func NewEngine(st *store.Store) *Engine {
	return &Engine{store: st}
}

func (e *Engine) GetDashboard(ctx context.Context, q AnalyticsQuery) (DashboardResponse, error) {
	q = normalizeQuery(q)
	if len(q.RepoIDs) == 0 {
		return DashboardResponse{ResolvedGranularity: "week", FullTimeline: []TimeBucket{}, WindowBuckets: []TimeBucket{}, Contributors: []ContributorSummary{}}, nil
	}

	// Load full range (unbounded by FromUnix/ToUnix) so FullTimeline always powers the brush slider.
	allCommits, err := e.store.QueryCommitsWithFiles(ctx, q.RepoIDs, q.BranchMode, q.BranchName, q.ExcludeMerges, nil, nil)
	if err != nil {
		return DashboardResponse{}, err
	}
	groups, err := e.store.ListAliasGroups(ctx)
	if err != nil {
		return DashboardResponse{}, err
	}
	noiseRules, err := e.store.ListNoiseRules(ctx)
	if err != nil {
		return DashboardResponse{}, err
	}

	resolver := identity.NewResolver(groups)
	var matcher *filter.Matcher
	activeRules := 0
	for _, r := range noiseRules {
		if r.Enabled {
			activeRules++
		}
	}
	if q.NoiseFilterEnabled {
		matcher = filter.NewMatcher(noiseRules)
	}

	if len(allCommits) == 0 {
		return DashboardResponse{
			ResolvedGranularity: "week",
			FullTimeline:        []TimeBucket{},
			WindowBuckets:       []TimeBucket{},
			Contributors:        []ContributorSummary{},
			NoiseImpact:         NoiseImpactSummary{ActiveRulesCount: activeRules},
		}, nil
	}

	minTS := allCommits[0].AuthoredAt
	maxTS := allCommits[len(allCommits)-1].AuthoredAt
	winStart := minTS
	winEnd := maxTS
	if q.FromUnix != nil && *q.FromUnix > winStart {
		winStart = *q.FromUnix
	}
	if q.ToUnix != nil && *q.ToUnix < winEnd {
		winEnd = *q.ToUnix
	}
	if winStart > winEnd {
		winStart = winEnd
	}

	gran := resolveGranularity(q.Granularity, winStart, winEnd)
	fullKeys := buildBucketKeys(minTS, maxTS, gran)
	fullIdx := make(map[int64]int, len(fullKeys))
	fullTimeline := make([]TimeBucket, len(fullKeys))
	for i, ts := range fullKeys {
		fullIdx[ts] = i
		fullTimeline[i] = TimeBucket{Timestamp: ts}
	}

	winKeys := buildBucketKeys(winStart, winEnd, gran)
	winIdx := make(map[int64]int, len(winKeys))
	winBuckets := make([]TimeBucket, len(winKeys))
	for i, ts := range winKeys {
		winIdx[ts] = i
		winBuckets[i] = TimeBucket{Timestamp: ts}
	}

	type contribAccum struct {
		summary ContributorSummary
		repos   map[int64]*RepoContribution
	}
	contribs := make(map[string]*contribAccum)
	var noiseImpact NoiseImpactSummary
	noiseImpact.ActiveRulesCount = activeRules

	totalCommits, totalAdd, totalDel := 0, 0, 0

	for _, c := range allCommits {
		add, del, exFiles, exAdd, exDel, skip := evaluateCommitFiles(c.Files, matcher, q.HideNoiseOnlyCommits)
		if skip {
			continue
		}
		bKey := bucketFloor(c.AuthoredAt, gran)
		if idx, ok := fullIdx[bKey]; ok {
			fullTimeline[idx].Commits++
			fullTimeline[idx].Additions += add
			fullTimeline[idx].Deletions += del
		}

		if c.AuthoredAt < winStart || c.AuthoredAt > winEnd {
			continue
		}

		noiseImpact.ExcludedFiles += exFiles
		noiseImpact.ExcludedAdditions += exAdd
		noiseImpact.ExcludedDeletions += exDel

		totalCommits++
		totalAdd += add
		totalDel += del

		wIdx, hasWin := winIdx[bKey]
		if hasWin {
			winBuckets[wIdx].Commits++
			winBuckets[wIdx].Additions += add
			winBuckets[wIdx].Deletions += del
		}

		author := resolver.Resolve(c.AuthorEmailNorm, c.AuthorName)
		acc, ok := contribs[author.Key]
		if !ok {
			acc = &contribAccum{
				summary: ContributorSummary{
					Key:          author.Key,
					GroupID:      author.GroupID,
					DisplayName:  author.DisplayName,
					PrimaryEmail: author.PrimaryEmail,
					AvatarColor:  author.AvatarColor,
					Series:       make([]int, len(winBuckets)),
				},
				repos: make(map[int64]*RepoContribution),
			}
			contribs[author.Key] = acc
		}
		acc.summary.Commits++
		acc.summary.Additions += add
		acc.summary.Deletions += del
		if hasWin {
			acc.summary.Series[wIdx] += metricDelta(q.Metric, 1, add, del)
		}

		rc, ok := acc.repos[c.RepoID]
		if !ok {
			rc = &RepoContribution{RepoID: c.RepoID, RepoName: c.RepoName}
			acc.repos[c.RepoID] = rc
		}
		rc.Commits++
		rc.Additions += add
		rc.Deletions += del
	}

	searchLower := strings.ToLower(strings.TrimSpace(q.SearchAuthor))
	list := make([]ContributorSummary, 0, len(contribs))
	sharedMaxY := 0
	for _, acc := range contribs {
		if searchLower != "" &&
			!strings.Contains(strings.ToLower(acc.summary.DisplayName), searchLower) &&
			!strings.Contains(strings.ToLower(acc.summary.PrimaryEmail), searchLower) {
			continue
		}
		for _, v := range acc.summary.Series {
			if v > sharedMaxY {
				sharedMaxY = v
			}
		}
		rb := make([]RepoContribution, 0, len(acc.repos))
		for _, rc := range acc.repos {
			rb = append(rb, *rc)
		}
		sort.Slice(rb, func(i, j int) bool { return rb[i].Commits > rb[j].Commits })
		acc.summary.RepoBreakdown = rb
		list = append(list, acc.summary)
	}

	sort.Slice(list, func(i, j int) bool {
		vi := metricValue(q.Metric, list[i])
		vj := metricValue(q.Metric, list[j])
		if vi != vj {
			return vi > vj
		}
		if list[i].Commits != list[j].Commits {
			return list[i].Commits > list[j].Commits
		}
		if list[i].Additions != list[j].Additions {
			return list[i].Additions > list[j].Additions
		}
		return strings.ToLower(list[i].DisplayName) < strings.ToLower(list[j].DisplayName)
	})
	for i := range list {
		list[i].Rank = i + 1
	}

	return DashboardResponse{
		ResolvedGranularity: gran,
		MinTimestamp:        minTS,
		MaxTimestamp:        maxTS,
		WindowStart:         winStart,
		WindowEnd:           winEnd,
		TotalCommits:        totalCommits,
		TotalAdditions:      totalAdd,
		TotalDeletions:      totalDel,
		FullTimeline:        fullTimeline,
		WindowBuckets:       winBuckets,
		SharedMaxY:          sharedMaxY,
		Contributors:        list,
		NoiseImpact:         noiseImpact,
	}, nil
}

func (e *Engine) GetContributorDetail(ctx context.Context, q ContributorDetailQuery) (ContributorDetailResponse, error) {
	q.AnalyticsQuery = normalizeQuery(q.AnalyticsQuery)
	commits, err := e.store.QueryCommitsWithFiles(ctx, q.RepoIDs, q.BranchMode, q.BranchName, q.ExcludeMerges, q.FromUnix, q.ToUnix)
	if err != nil {
		return ContributorDetailResponse{}, err
	}
	groups, err := e.store.ListAliasGroups(ctx)
	if err != nil {
		return ContributorDetailResponse{}, err
	}
	noiseRules, err := e.store.ListNoiseRules(ctx)
	if err != nil {
		return ContributorDetailResponse{}, err
	}
	resolver := identity.NewResolver(groups)
	var matcher *filter.Matcher
	if q.NoiseFilterEnabled {
		matcher = filter.NewMatcher(noiseRules)
	}

	searchLower := strings.ToLower(strings.TrimSpace(q.SearchText))
	var summary ContributorSummary
	repos := make(map[int64]*RepoContribution)
	dirStats := make(map[string]*PathStat)
	fileStats := make(map[string]*PathStat)
	langStats := make(map[string]*LanguageStat)
	commitDetails := make([]CommitDetail, 0)

	totalLangLines := 0

	for _, c := range commits {
		author := resolver.Resolve(c.AuthorEmailNorm, c.AuthorName)
		if author.Key != q.AuthorKey {
			continue
		}
		add, del, _, _, _, skip := evaluateCommitFiles(c.Files, matcher, q.HideNoiseOnlyCommits)
		if skip {
			continue
		}
		if summary.Key == "" {
			summary = ContributorSummary{
				Key:          author.Key,
				GroupID:      author.GroupID,
				DisplayName:  author.DisplayName,
				PrimaryEmail: author.PrimaryEmail,
				AvatarColor:  author.AvatarColor,
			}
		}
		summary.Commits++
		summary.Additions += add
		summary.Deletions += del

		rc, ok := repos[c.RepoID]
		if !ok {
			rc = &RepoContribution{RepoID: c.RepoID, RepoName: c.RepoName}
			repos[c.RepoID] = rc
		}
		rc.Commits++
		rc.Additions += add
		rc.Deletions += del

		seenDirs := make(map[string]bool)
		seenLangs := make(map[string]bool)
		fDetails := make([]CommitFileDetail, 0, len(c.Files))
		for _, f := range c.Files {
			noisy := matcher != nil && matcher.IsNoisy(f.Path)
			fDetails = append(fDetails, CommitFileDetail{
				FilePath:  f.Path,
				Extension: f.Extension,
				Additions: f.Additions,
				Deletions: f.Deletions,
				IsBinary:  f.IsBinary,
				IsNoisy:   noisy,
			})
			if noisy {
				continue
			}

			fs, ok := fileStats[f.Path]
			if !ok {
				fs = &PathStat{Path: f.Path}
				fileStats[f.Path] = fs
			}
			fs.Commits++
			fs.Additions += f.Additions
			fs.Deletions += f.Deletions

			dirKey := topDirectory(f.Path)
			ds, ok := dirStats[dirKey]
			if !ok {
				ds = &PathStat{Path: dirKey}
				dirStats[dirKey] = ds
			}
			if !seenDirs[dirKey] {
				ds.Commits++
				seenDirs[dirKey] = true
			}
			ds.Additions += f.Additions
			ds.Deletions += f.Deletions

			ls, ok := langStats[f.Extension]
			if !ok {
				ls = &LanguageStat{Extension: f.Extension, Language: ExtensionToLanguage(f.Extension)}
				langStats[f.Extension] = ls
			}
			if !seenLangs[f.Extension] {
				ls.Commits++
				seenLangs[f.Extension] = true
			}
			ls.Additions += f.Additions
			ls.Deletions += f.Deletions
			totalLangLines += f.Additions + f.Deletions
		}

		if searchLower == "" || strings.Contains(strings.ToLower(c.Subject), searchLower) || strings.Contains(strings.ToLower(c.SHA), searchLower) {
			short := c.SHA
			if len(short) > 7 {
				short = short[:7]
			}
			commitDetails = append(commitDetails, CommitDetail{
				RepoID:     c.RepoID,
				RepoName:   c.RepoName,
				SHA:        c.SHA,
				ShortSHA:   short,
				AuthoredAt: c.AuthoredAt,
				Subject:    c.Subject,
				IsMerge:    c.IsMerge,
				Additions:  add,
				Deletions:  del,
				Files:      fDetails,
			})
		}
	}

	// Reverse commits so newest appears first
	for i, j := 0, len(commitDetails)-1; i < j; i, j = i+1, j-1 {
		commitDetails[i], commitDetails[j] = commitDetails[j], commitDetails[i]
	}

	for _, rc := range repos {
		summary.RepoBreakdown = append(summary.RepoBreakdown, *rc)
	}
	sort.Slice(summary.RepoBreakdown, func(i, j int) bool { return summary.RepoBreakdown[i].Commits > summary.RepoBreakdown[j].Commits })

	topDirs := mapToSortedPathStats(dirStats, 25)
	topFiles := mapToSortedPathStats(fileStats, 40)

	langs := make([]LanguageStat, 0, len(langStats))
	for _, ls := range langStats {
		if totalLangLines > 0 {
			ls.Percentage = math.Round(float64(ls.Additions+ls.Deletions)*1000/float64(totalLangLines)) / 10
		}
		langs = append(langs, *ls)
	}
	sort.Slice(langs, func(i, j int) bool {
		return (langs[i].Additions + langs[i].Deletions) > (langs[j].Additions + langs[j].Deletions)
	})

	return ContributorDetailResponse{
		Summary:        summary,
		Commits:        commitDetails,
		TopDirectories: topDirs,
		TopFiles:       topFiles,
		Languages:      langs,
	}, nil
}

func evaluateCommitFiles(files []store.CommitFileRecord, matcher *filter.Matcher, hideNoiseOnly bool) (add, del, exFiles, exAdd, exDel int, skip bool) {
	if len(files) == 0 {
		return 0, 0, 0, 0, 0, false
	}
	cleanFiles := 0
	for _, f := range files {
		if matcher != nil && matcher.IsNoisy(f.Path) {
			exFiles++
			exAdd += f.Additions
			exDel += f.Deletions
			continue
		}
		cleanFiles++
		add += f.Additions
		del += f.Deletions
	}
	if hideNoiseOnly && cleanFiles == 0 {
		return 0, 0, exFiles, exAdd, exDel, true
	}
	return add, del, exFiles, exAdd, exDel, false
}

func normalizeQuery(q AnalyticsQuery) AnalyticsQuery {
	if q.BranchMode == "" {
		q.BranchMode = "default"
	}
	if q.Metric == "" {
		q.Metric = "commits"
	}
	if q.Granularity == "" {
		q.Granularity = "auto"
	}
	return q
}

func resolveGranularity(g string, start, end int64) string {
	if g == "day" || g == "week" || g == "month" {
		return g
	}
	if end-start < 60*86400 {
		return "day"
	}
	return "week"
}

func bucketFloor(unixTS int64, gran string) int64 {
	t := time.Unix(unixTS, 0).UTC()
	switch gran {
	case "day":
		return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC).Unix()
	case "month":
		return time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, time.UTC).Unix()
	default: // Sunday-start week (matches GitHub Contributors)
		d := time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
		return d.AddDate(0, 0, -int(d.Weekday())).Unix()
	}
}

func nextBucket(ts int64, gran string) int64 {
	t := time.Unix(ts, 0).UTC()
	switch gran {
	case "day":
		return t.AddDate(0, 0, 1).Unix()
	case "month":
		return t.AddDate(0, 1, 0).Unix()
	default:
		return t.AddDate(0, 0, 7).Unix()
	}
}

func buildBucketKeys(startTS, endTS int64, gran string) []int64 {
	first := bucketFloor(startTS, gran)
	last := bucketFloor(endTS, gran)
	var keys []int64
	for cur := first; cur <= last; cur = nextBucket(cur, gran) {
		keys = append(keys, cur)
	}
	return keys
}

func metricDelta(metric string, commits, add, del int) int {
	switch metric {
	case "additions":
		return add
	case "deletions":
		return del
	default:
		return commits
	}
}

func metricValue(metric string, c ContributorSummary) int {
	return metricDelta(metric, c.Commits, c.Additions, c.Deletions)
}

func topDirectory(filePath string) string {
	d := path.Dir(strings.ReplaceAll(filePath, "\\", "/"))
	if d == "." || d == "" {
		return "(root)"
	}
	parts := strings.Split(d, "/")
	if len(parts) > 2 {
		return parts[0] + "/" + parts[1]
	}
	return d
}

func mapToSortedPathStats(m map[string]*PathStat, limit int) []PathStat {
	out := make([]PathStat, 0, len(m))
	for _, v := range m {
		out = append(out, *v)
	}
	sort.Slice(out, func(i, j int) bool {
		li := out[i].Additions + out[i].Deletions
		lj := out[j].Additions + out[j].Deletions
		if li != lj {
			return li > lj
		}
		return out[i].Commits > out[j].Commits
	})
	if len(out) > limit {
		out = out[:limit]
	}
	return out
}

func ExtensionToLanguage(ext string) string {
	m := map[string]string{
		".go": "Go", ".ts": "TypeScript", ".tsx": "TypeScript", ".js": "JavaScript", ".jsx": "JavaScript",
		".py": "Python", ".rs": "Rust", ".cs": "C#", ".java": "Java", ".kt": "Kotlin",
		".cpp": "C++", ".c": "C", ".h": "C/C++ Header", ".swift": "Swift", ".rb": "Ruby",
		".php": "PHP", ".html": "HTML", ".css": "CSS", ".scss": "SCSS", ".json": "JSON",
		".yaml": "YAML", ".yml": "YAML", ".toml": "TOML", ".md": "Markdown", ".sql": "SQL",
		".sh": "Shell", ".ps1": "PowerShell", ".xml": "XML", "(none)": "No extension",
	}
	if lang, ok := m[strings.ToLower(ext)]; ok {
		return lang
	}
	return strings.TrimPrefix(strings.ToUpper(ext), ".")
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `go test -v ./internal/analytics/...`
Expected: PASS.

- [ ] **Step 5: Commit**

Run:
```powershell
git add internal/analytics
git commit -m "feat: add analytics engine with bucketing, shared scales, alias merging, noise filtering, multi-repo, and drill-down"
```

---

### Task 8: CSV & JSON Exporter (`internal/exporter`) & Full Wails IPC Layer (`app.go`)

**Files:**
- Create: `internal/exporter/exporter.go`
- Create: `internal/exporter/exporter_test.go`
- Modify: `app.go`
- Create: `app_test.go`

**Interfaces:**
- Consumes: `internal/gitexec`, `internal/keyring`, `internal/store`, `internal/repo`, `internal/identity`, `internal/analytics`.
- Produces:
  - `exporter.WriteSummaryCSV(w io.Writer, dash analytics.DashboardResponse) error`
  - `exporter.WriteCommitsCSV(w io.Writer, commits []analytics.CommitDetail) error`
  - `exporter.WriteReportJSON(w io.Writer, q analytics.AnalyticsQuery, dash analytics.DashboardResponse) error`
  - All Wails-bound IPC methods on `*App` from Spec Section 3.

- [ ] **Step 1: Write failing tests for `internal/exporter` and `app_test.go`**

Create `internal/exporter/exporter_test.go`:
```go
package exporter

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"

	"github.com/krl76/GitCheckCommits/internal/analytics"
)

func TestExportCSVAndJSON(t *testing.T) {
	dash := analytics.DashboardResponse{
		TotalCommits: 10,
		Contributors: []analytics.ContributorSummary{
			{Rank: 1, DisplayName: "Alice, Dev", PrimaryEmail: "alice@example.com", Commits: 10, Additions: 500, Deletions: 25},
		},
	}

	var csvBuf bytes.Buffer
	if err := WriteSummaryCSV(&csvBuf, dash); err != nil {
		t.Fatalf("WriteSummaryCSV failed: %v", err)
	}
	out := csvBuf.String()
	if !strings.Contains(out, `"Alice, Dev"`) || !strings.Contains(out, "500") {
		t.Fatalf("unexpected CSV: %s", out)
	}

	var jsonBuf bytes.Buffer
	if err := WriteReportJSON(&jsonBuf, analytics.AnalyticsQuery{Metric: "commits"}, dash); err != nil {
		t.Fatalf("WriteReportJSON failed: %v", err)
	}
	var parsed map[string]any
	if err := json.Unmarshal(jsonBuf.Bytes(), &parsed); err != nil {
		t.Fatalf("invalid JSON: %v", err)
	}
	if parsed["query"] == nil || parsed["dashboard"] == nil {
		t.Fatalf("missing top-level fields: %+v", parsed)
	}
}
```

Create `app_test.go`:
```go
package main

import (
	"context"
	"encoding/base64"
	"os"
	"path/filepath"
	"testing"

	"github.com/krl76/GitCheckCommits/internal/analytics"
	"github.com/krl76/GitCheckCommits/internal/gitexec"
	"github.com/krl76/GitCheckCommits/internal/keyring"
	"github.com/krl76/GitCheckCommits/internal/store"
)

func TestAppEndToEndWithoutGUI(t *testing.T) {
	st, err := store.Open("file:" + t.Name() + "?mode=memory&cache=shared")
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	defer st.Close()

	savePath := filepath.Join(t.TempDir(), "out.png")
	app := newAppWithDeps(st, gitexec.NewRunner(""), keyring.NewMemoryStore(), t.TempDir())
	app.ctx = context.Background()
	app.saveDialog = func(defaultName string, pattern string) (string, error) { return savePath, nil }

	// Build a tiny real git repo
	repoDir := t.TempDir()
	runner := gitexec.NewRunner("")
	_, _ = runner.Run(app.ctx, repoDir, "", "init", "-b", "main")
	_, _ = runner.Run(app.ctx, repoDir, "", "config", "user.name", "krl76")
	_, _ = runner.Run(app.ctx, repoDir, "", "config", "user.email", "krl76@example.com")
	_ = os.WriteFile(filepath.Join(repoDir, "main.go"), []byte("package main\n"), 0o644)
	_, _ = runner.Run(app.ctx, repoDir, "", "add", ".")
	_, _ = runner.Run(app.ctx, repoDir, "", "commit", "-m", "first")

	r, err := app.AddLocalRepo(repoDir, "sample")
	if err != nil {
		t.Fatalf("AddLocalRepo: %v", err)
	}
	if err := app.SyncRepo(r.ID); err != nil {
		t.Fatalf("SyncRepo: %v", err)
	}

	dash, err := app.GetDashboard(analytics.AnalyticsQuery{
		RepoIDs:            []int64{r.ID},
		BranchMode:         "default",
		ExcludeMerges:      true,
		Metric:             "commits",
		NoiseFilterEnabled: true,
	})
	if err != nil || dash.TotalCommits != 1 || len(dash.Contributors) != 1 {
		t.Fatalf("unexpected dashboard: %+v err=%v", dash, err)
	}

	// Verify PNG saving
	raw := base64.StdEncoding.EncodeToString([]byte("fakepng"))
	written, err := app.SavePNGFile("chart.png", "data:image/png;base64,"+raw)
	if err != nil || written != savePath {
		t.Fatalf("SavePNGFile failed: %q err=%v", written, err)
	}
}
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `go test ./internal/exporter/... .`
Expected: FAIL.

- [ ] **Step 3: Implement `internal/exporter/exporter.go` and full `app.go`**

Create `internal/exporter/exporter.go`:
```go
package exporter

import (
	"encoding/csv"
	"encoding/json"
	"io"
	"strconv"
	"time"

	"github.com/krl76/GitCheckCommits/internal/analytics"
)

func WriteSummaryCSV(w io.Writer, dash analytics.DashboardResponse) error {
	cw := csv.NewWriter(w)
	if err := cw.Write([]string{"Rank", "Author", "Email", "Commits", "Additions", "Deletions"}); err != nil {
		return err
	}
	for _, c := range dash.Contributors {
		row := []string{
			strconv.Itoa(c.Rank),
			c.DisplayName,
			c.PrimaryEmail,
			strconv.Itoa(c.Commits),
			strconv.Itoa(c.Additions),
			strconv.Itoa(c.Deletions),
		}
		if err := cw.Write(row); err != nil {
			return err
		}
	}
	cw.Flush()
	return cw.Error()
}

func WriteCommitsCSV(w io.Writer, commits []analytics.CommitDetail) error {
	cw := csv.NewWriter(w)
	if err := cw.Write([]string{"Repository", "SHA", "DateUTC", "Subject", "IsMerge", "Additions", "Deletions"}); err != nil {
		return err
	}
	for _, c := range commits {
		row := []string{
			c.RepoName,
			c.SHA,
			time.Unix(c.AuthoredAt, 0).UTC().Format(time.RFC3339),
			c.Subject,
			strconv.FormatBool(c.IsMerge),
			strconv.Itoa(c.Additions),
			strconv.Itoa(c.Deletions),
		}
		if err := cw.Write(row); err != nil {
			return err
		}
	}
	cw.Flush()
	return cw.Error()
}

func WriteReportJSON(w io.Writer, q analytics.AnalyticsQuery, dash analytics.DashboardResponse) error {
	payload := map[string]any{
		"exportedAt": time.Now().UTC().Format(time.RFC3339),
		"query":      q,
		"dashboard":  dash,
	}
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	return enc.Encode(payload)
}
```

Replace `app.go`:
```go
package main

import (
	"context"
	"encoding/base64"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"

	"github.com/krl76/GitCheckCommits/internal/analytics"
	"github.com/krl76/GitCheckCommits/internal/exporter"
	"github.com/krl76/GitCheckCommits/internal/gitexec"
	"github.com/krl76/GitCheckCommits/internal/identity"
	"github.com/krl76/GitCheckCommits/internal/keyring"
	"github.com/krl76/GitCheckCommits/internal/repo"
	"github.com/krl76/GitCheckCommits/internal/store"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

type AddRemoteRepoRequest struct {
	URL   string `json:"url"`
	Name  string `json:"name"`
	Token string `json:"token"`
}

type AliasState struct {
	Groups      []store.AliasGroup             `json:"groups"`
	Ungrouped   []store.RawAuthorIdentity      `json:"ungrouped"`
	Suggestions []identity.DuplicateSuggestion `json:"suggestions"`
}

type AppSettings struct {
	Theme                string `json:"theme"`
	AvatarsOnlineEnabled bool   `json:"avatarsOnlineEnabled"`
	GitBinaryPath        string `json:"gitBinaryPath"`
}

type App struct {
	ctx        context.Context
	store      *store.Store
	runner     *gitexec.Runner
	tokens     keyring.TokenStore
	repoMgr    *repo.Manager
	analytics  *analytics.Engine
	openDialog func() (string, error)
	saveDialog func(defaultName, pattern string) (string, error)
	emitEvent  func(name string, data any)
}

func NewApp() *App {
	return &App{}
}

func newAppWithDeps(st *store.Store, runner *gitexec.Runner, tokens keyring.TokenStore, cacheRoot string) *App {
	a := &App{
		store:     st,
		runner:    runner,
		tokens:    tokens,
		analytics: analytics.NewEngine(st),
	}
	a.repoMgr = repo.NewManager(st, runner, tokens, cacheRoot, func(p repo.SyncProgress) {
		if a.emitEvent != nil {
			a.emitEvent("sync:progress", p)
		}
	})
	return a
}

func (a *App) startup(ctx context.Context) {
	a.ctx = ctx
	cfgDir, err := os.UserConfigDir()
	if err != nil {
		cfgDir = "."
	}
	appDir := filepath.Join(cfgDir, "GitCheckCommits")
	_ = os.MkdirAll(appDir, 0o755)

	st, err := store.Open(filepath.Join(appDir, "cache.db"))
	if err != nil {
		panic(fmt.Errorf("failed to open sqlite cache: %w", err))
	}
	gitBin, _ := st.GetSetting(ctx, "git_binary_path")
	runner := gitexec.NewRunner(gitBin)
	tokens := keyring.NewOSStore()

	a.store = st
	a.runner = runner
	a.tokens = tokens
	a.analytics = analytics.NewEngine(st)
	a.emitEvent = func(name string, data any) {
		runtime.EventsEmit(a.ctx, name, data)
	}
	a.openDialog = func() (string, error) {
		return runtime.OpenDirectoryDialog(a.ctx, runtime.OpenDialogOptions{Title: "Select Git Repository Folder"})
	}
	a.saveDialog = func(defaultName, pattern string) (string, error) {
		return runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
			Title:           "Export Report",
			DefaultFilename: defaultName,
			Filters:         []runtime.FileFilter{{DisplayName: pattern, Pattern: pattern}},
		})
	}
	a.repoMgr = repo.NewManager(st, runner, tokens, filepath.Join(appDir, "repos"), func(p repo.SyncProgress) {
		if a.emitEvent != nil {
			a.emitEvent("sync:progress", p)
		}
	})
}

func (a *App) shutdown(ctx context.Context) {
	if a.store != nil {
		_ = a.store.Close()
	}
}

func (a *App) CheckGitAvailable() gitexec.GitStatus {
	return a.runner.CheckGit(a.ctx)
}

func (a *App) PickLocalDirectory() (string, error) {
	return a.openDialog()
}

func (a *App) AddLocalRepo(path string, name string) (store.Repository, error) {
	return a.repoMgr.AddLocal(a.ctx, path, name)
}

func (a *App) AddRemoteRepo(req AddRemoteRepoRequest) (store.Repository, error) {
	return a.repoMgr.AddRemote(a.ctx, req.URL, req.Name, req.Token)
}

func (a *App) UpdateRemoteToken(repoID int64, token string) error {
	return a.repoMgr.UpdateRemoteToken(a.ctx, repoID, token)
}

func (a *App) RemoveRepo(repoID int64) error {
	return a.repoMgr.Remove(a.ctx, repoID)
}

func (a *App) ListRepos() ([]store.Repository, error) {
	return a.store.ListRepos(a.ctx)
}

func (a *App) SyncRepo(repoID int64) error {
	return a.repoMgr.Sync(a.ctx, repoID)
}

func (a *App) SyncRepos(repoIDs []int64) error {
	var wg sync.WaitGroup
	errCh := make(chan error, len(repoIDs))
	for _, id := range repoIDs {
		wg.Add(1)
		go func(rid int64) {
			defer wg.Done()
			if err := a.repoMgr.Sync(a.ctx, rid); err != nil {
				errCh <- err
			}
		}(id)
	}
	wg.Wait()
	close(errCh)
	for err := range errCh {
		return err
	}
	return nil
}

func (a *App) CancelSync(repoID int64) {
	a.repoMgr.Cancel(repoID)
}

func (a *App) ListBranches(repoIDs []int64) ([]string, error) {
	return a.store.ListBranchNames(a.ctx, repoIDs)
}

func (a *App) ListWorkspaces() ([]store.Workspace, error) {
	return a.store.ListWorkspaces(a.ctx)
}

func (a *App) SaveWorkspace(ws store.Workspace) (store.Workspace, error) {
	return a.store.SaveWorkspace(a.ctx, ws)
}

func (a *App) DeleteWorkspace(id int64) error {
	return a.store.DeleteWorkspace(a.ctx, id)
}

func (a *App) GetDashboard(q analytics.AnalyticsQuery) (analytics.DashboardResponse, error) {
	return a.analytics.GetDashboard(a.ctx, q)
}

func (a *App) GetContributorDetail(q analytics.ContributorDetailQuery) (analytics.ContributorDetailResponse, error) {
	return a.analytics.GetContributorDetail(a.ctx, q)
}

func (a *App) ListAliases() (AliasState, error) {
	groups, err := a.store.ListAliasGroups(a.ctx)
	if err != nil {
		return AliasState{}, err
	}
	raw, err := a.store.ListRawAuthorIdentities(a.ctx)
	if err != nil {
		return AliasState{}, err
	}
	grouped := make(map[string]bool)
	for _, g := range groups {
		for _, m := range g.MemberEmails {
			grouped[m] = true
		}
	}
	ungrouped := make([]store.RawAuthorIdentity, 0)
	for _, r := range raw {
		if !grouped[r.EmailNorm] {
			ungrouped = append(ungrouped, r)
		}
	}
	return AliasState{
		Groups:      groups,
		Ungrouped:   ungrouped,
		Suggestions: identity.SuggestDuplicates(raw, groups),
	}, nil
}

func (a *App) SaveAliasGroup(g store.AliasGroup) (store.AliasGroup, error) {
	return a.store.SaveAliasGroup(a.ctx, g, "manual")
}

func (a *App) DeleteAliasGroup(groupID int64) error {
	return a.store.DeleteAliasGroup(a.ctx, groupID)
}

func (a *App) ImportMailmap(repoID int64) (int, error) {
	content, err := a.repoMgr.ReadMailmap(a.ctx, repoID)
	if err != nil || strings.TrimSpace(content) == "" {
		return 0, err
	}
	entries := identity.ParseMailmap(content)
	byProper := make(map[string]*store.AliasGroup)
	for _, e := range entries {
		g, ok := byProper[e.ProperEmail]
		if !ok {
			g = &store.AliasGroup{
				CanonicalName:  e.ProperName,
				CanonicalEmail: e.ProperEmail,
				MemberEmails:   []string{e.ProperEmail},
			}
			byProper[e.ProperEmail] = g
		}
		g.MemberEmails = append(g.MemberEmails, e.CommitEmail)
	}
	count := 0
	for _, g := range byProper {
		if _, err := a.store.SaveAliasGroup(a.ctx, *g, "mailmap"); err != nil {
			return count, err
		}
		count++
	}
	return count, nil
}

func (a *App) ListNoiseRules() ([]store.NoiseRule, error) {
	return a.store.ListNoiseRules(a.ctx)
}

func (a *App) SaveNoiseRules(rules []store.NoiseRule) error {
	return a.store.SaveNoiseRules(a.ctx, rules)
}

func (a *App) ResetNoiseRulesToDefault() ([]store.NoiseRule, error) {
	return a.store.ResetNoiseRulesToDefault(a.ctx)
}

func (a *App) GetSettings() (AppSettings, error) {
	theme, _ := a.store.GetSetting(a.ctx, "theme")
	if theme == "" {
		theme = "dark"
	}
	avatars, _ := a.store.GetSetting(a.ctx, "avatars_online_enabled")
	gitBin, _ := a.store.GetSetting(a.ctx, "git_binary_path")
	return AppSettings{
		Theme:                theme,
		AvatarsOnlineEnabled: avatars == "true",
		GitBinaryPath:        gitBin,
	}, nil
}

func (a *App) SaveSettings(s AppSettings) error {
	if err := a.store.SetSetting(a.ctx, "theme", s.Theme); err != nil {
		return err
	}
	av := "false"
	if s.AvatarsOnlineEnabled {
		av = "true"
	}
	if err := a.store.SetSetting(a.ctx, "avatars_online_enabled", av); err != nil {
		return err
	}
	if err := a.store.SetSetting(a.ctx, "git_binary_path", s.GitBinaryPath); err != nil {
		return err
	}
	a.runner.SetBinary(s.GitBinaryPath)
	return nil
}

func (a *App) ExportCSV(q analytics.AnalyticsQuery, mode string) (string, error) {
	defaultName := "contributors-summary.csv"
	if mode == "commits" {
		defaultName = "contributors-commits.csv"
	}
	outPath, err := a.saveDialog(defaultName, "*.csv")
	if err != nil || outPath == "" {
		return "", err
	}
	f, err := os.Create(outPath)
	if err != nil {
		return "", err
	}
	defer f.Close()

	dash, err := a.analytics.GetDashboard(a.ctx, q)
	if err != nil {
		return "", err
	}
	if mode == "commits" {
		var all []analytics.CommitDetail
		for _, c := range dash.Contributors {
			det, err := a.analytics.GetContributorDetail(a.ctx, analytics.ContributorDetailQuery{
				AnalyticsQuery: q,
				AuthorKey:      c.Key,
			})
			if err != nil {
				return "", err
			}
			all = append(all, det.Commits...)
		}
		if err := exporter.WriteCommitsCSV(f, all); err != nil {
			return "", err
		}
		return outPath, nil
	}
	if err := exporter.WriteSummaryCSV(f, dash); err != nil {
		return "", err
	}
	return outPath, nil
}

func (a *App) ExportJSON(q analytics.AnalyticsQuery) (string, error) {
	outPath, err := a.saveDialog("contributors-report.json", "*.json")
	if err != nil || outPath == "" {
		return "", err
	}
	dash, err := a.analytics.GetDashboard(a.ctx, q)
	if err != nil {
		return "", err
	}
	f, err := os.Create(outPath)
	if err != nil {
		return "", err
	}
	defer f.Close()
	if err := exporter.WriteReportJSON(f, q, dash); err != nil {
		return "", err
	}
	return outPath, nil
}

func (a *App) SavePNGFile(defaultName string, dataURL string) (string, error) {
	outPath, err := a.saveDialog(defaultName, "*.png")
	if err != nil || outPath == "" {
		return "", err
	}
	b64 := dataURL
	if idx := strings.Index(b64, ","); idx != -1 {
		b64 = b64[idx+1:]
	}
	raw, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return "", err
	}
	if err := os.WriteFile(outPath, raw, 0o644); err != nil {
		return "", err
	}
	return outPath, nil
}
```

- [ ] **Step 4: Run all Go tests and generate Wails TypeScript bindings**

Run:
```powershell
go test -v ./...
wails generate module
```
Expected: All Go packages pass; Wails generates `frontend/wailsjs/go/main/App.js` & `App.d.ts`.

- [ ] **Step 5: Commit**

Run:
```powershell
git add internal/exporter app.go app_test.go
git commit -m "feat: add CSV/JSON exporter and full Wails IPC bindings"
```

---

### Task 9: Frontend Core — Typed IPC Client, Zustand Store & Formatting/Chart Utilities

**Files:**
- Create: `frontend/src/api/types.ts`
- Create: `frontend/src/api/client.ts`
- Create: `frontend/src/utils/format.ts`
- Create: `frontend/src/utils/format.test.ts`
- Create: `frontend/src/utils/chartOptions.ts`
- Create: `frontend/src/utils/chartOptions.test.ts`
- Create: `frontend/src/store/useAppStore.ts`
- Create: `frontend/src/store/useAppStore.test.ts`

**Interfaces:**
- Consumes: Wails generated `frontend/wailsjs/go/main/App` and `frontend/wailsjs/runtime/runtime`.
- Produces:
  - `api` typed object wrapping every Go IPC call + `onSyncProgress(cb)`
  - `useAppStore` Zustand hook with `repos`, `selectedRepoIds`, `workspaces`, `filters`, `dashboard`, `syncProgress`, `activeAuthorKey`, actions (`loadInitial`, `refreshDashboard`, `setPeriodPreset`, `setBrushRange`, `toggleRepoSelection`, `selectWorkspace`, etc.)
  - `buildOverviewOption`, `buildMiniChartOption`, `buildLanguageChartOption`
  - `formatCount`, `formatShortDate`, `formatAxisMonth`, `formatRelativeSync`, `getInitials`, `computePeriodBounds`

- [ ] **Step 1: Write failing Vitest tests for `format.ts`, `chartOptions.ts`, and `useAppStore.ts`**

Create `frontend/src/utils/format.test.ts`:
```ts
import { computePeriodBounds, formatCount, getInitials } from "./format";

describe("format utilities", () => {
  it("formats large counts with spaces like GitHub RU/intl", () => {
    expect(formatCount(15661)).toBe("15 661");
    expect(formatCount(94)).toBe("94");
  });

  it("extracts initials cleanly", () => {
    expect(getInitials("Kirill K")).toBe("KK");
    expect(getInitials("krl76")).toBe("KR");
  });

  it("computes period preset bounds relative to maxTimestamp", () => {
    const maxTs = 1767225600; // 2026-01-01 UTC
    expect(computePeriodBounds("all", maxTs)).toEqual({ fromUnix: null, toUnix: null });
    const d30 = computePeriodBounds("30d", maxTs);
    expect(d30.toUnix).toBe(maxTs);
    expect(d30.fromUnix).toBe(maxTs - 30 * 86400);
  });
});
```

Create `frontend/src/utils/chartOptions.test.ts`:
```ts
import { buildMiniChartOption, buildOverviewOption } from "./chartOptions";
import type { TimeBucket } from "../api/types";

describe("chartOptions", () => {
  const buckets: TimeBucket[] = [
    { timestamp: 1735689600, commits: 4, additions: 100, deletions: 10 },
    { timestamp: 1736294400, commits: 12, additions: 300, deletions: 40 },
  ];

  it("locks contributor mini-chart Y-axis to sharedMaxY and aligns X length", () => {
    const opt = buildMiniChartOption(buckets, [4, 0], 50, "commits", true);
    expect((opt.yAxis as { max?: number }).max).toBe(50);
    expect(((opt.xAxis as { data: string[] }).data)).toHaveLength(2);
  });

  it("includes dataZoom slider on overview chart", () => {
    const opt = buildOverviewOption(buckets, "commits", 0, 100, true);
    expect(Array.isArray(opt.dataZoom)).toBe(true);
    expect((opt.dataZoom as unknown[]).length).toBeGreaterThan(0);
  });
});
```

Create `frontend/src/store/useAppStore.test.ts`:
```ts
import { vi } from "vitest";

vi.mock("../api/client", () => ({
  api: {
    listBranches: vi.fn().mockResolvedValue(["main"]),
    getDashboard: vi.fn().mockResolvedValue(null),
  },
}));

import { useAppStore } from "./useAppStore";

describe("useAppStore", () => {
  it("toggles repository selection without duplicating IDs", () => {
    useAppStore.setState({ selectedRepoIds: [1] });
    useAppStore.getState().toggleRepoSelection(2);
    expect(useAppStore.getState().selectedRepoIds).toEqual([1, 2]);
    useAppStore.getState().toggleRepoSelection(1);
    expect(useAppStore.getState().selectedRepoIds).toEqual([2]);
  });
});
```

- [ ] **Step 2: Run Vitest to verify tests fail**

Run: `Set-Location E:\Projects\GitCheckCommits\frontend; npm test`
Expected: FAIL (modules do not exist yet).

- [ ] **Step 3: Implement `api/types.ts`, `api/client.ts`, `utils/format.ts`, `utils/chartOptions.ts`, `store/useAppStore.ts`**

Create `frontend/src/api/types.ts`:
```ts
export interface GitStatus {
  available: boolean;
  version: string;
  binaryPath: string;
}

export interface Repository {
  id: number;
  name: string;
  sourceType: "local" | "remote";
  sourceLocation: string;
  cachePath: string;
  defaultBranch: string;
  hasToken: boolean;
  lastSyncedAt: number | null;
  lastError: string;
  createdAt: number;
}

export interface SyncProgress {
  repoId: number;
  stage: "cloning" | "fetching" | "indexing" | "done" | "error" | "cancelled";
  processedCommits: number;
  message: string;
}

export interface Workspace {
  id: number;
  name: string;
  repoIds: number[];
  createdAt: number;
}

export type MetricType = "commits" | "additions" | "deletions";
export type PeriodPreset = "all" | "30d" | "3m" | "1y" | "custom";
export type BranchMode = "default" | "all" | "specific";

export interface AnalyticsQuery {
  repoIds: number[];
  branchMode: BranchMode;
  branchName: string;
  excludeMerges: boolean;
  fromUnix: number | null;
  toUnix: number | null;
  metric: MetricType;
  granularity: "auto" | "day" | "week" | "month";
  noiseFilterEnabled: boolean;
  hideNoiseOnlyCommits: boolean;
  searchAuthor: string;
}

export interface TimeBucket {
  timestamp: number;
  commits: number;
  additions: number;
  deletions: number;
}

export interface RepoContribution {
  repoId: number;
  repoName: string;
  commits: number;
  additions: number;
  deletions: number;
}

export interface ContributorSummary {
  key: string;
  groupId: number;
  rank: number;
  displayName: string;
  primaryEmail: string;
  avatarColor: string;
  commits: number;
  additions: number;
  deletions: number;
  series: number[];
  repoBreakdown: RepoContribution[];
}

export interface NoiseImpactSummary {
  excludedFiles: number;
  excludedAdditions: number;
  excludedDeletions: number;
  activeRulesCount: number;
}

export interface DashboardResponse {
  resolvedGranularity: string;
  minTimestamp: number;
  maxTimestamp: number;
  windowStart: number;
  windowEnd: number;
  totalCommits: number;
  totalAdditions: number;
  totalDeletions: number;
  fullTimeline: TimeBucket[];
  windowBuckets: TimeBucket[];
  sharedMaxY: number;
  contributors: ContributorSummary[];
  noiseImpact: NoiseImpactSummary;
}

export interface CommitFileDetail {
  filePath: string;
  extension: string;
  additions: number;
  deletions: number;
  isBinary: boolean;
  isNoisy: boolean;
}

export interface CommitDetail {
  repoId: number;
  repoName: string;
  sha: string;
  shortSha: string;
  authoredAt: number;
  subject: string;
  isMerge: boolean;
  additions: number;
  deletions: number;
  files: CommitFileDetail[];
}

export interface PathStat {
  path: string;
  commits: number;
  additions: number;
  deletions: number;
}

export interface LanguageStat {
  extension: string;
  language: string;
  commits: number;
  additions: number;
  deletions: number;
  percentage: number;
}

export interface ContributorDetailResponse {
  summary: ContributorSummary;
  commits: CommitDetail[];
  topDirectories: PathStat[];
  topFiles: PathStat[];
  languages: LanguageStat[];
}

export interface AliasGroup {
  id: number;
  canonicalName: string;
  canonicalEmail: string;
  avatarColor: string;
  memberEmails: string[];
}

export interface RawAuthorIdentity {
  emailNorm: string;
  latestName: string;
  commitCount: number;
}

export interface DuplicateSuggestion {
  reason: string;
  suggestedName: string;
  emails: string[];
}

export interface AliasState {
  groups: AliasGroup[];
  ungrouped: RawAuthorIdentity[];
  suggestions: DuplicateSuggestion[];
}

export interface NoiseRule {
  id: number;
  pattern: string;
  category: string;
  enabled: boolean;
  isPreset: boolean;
}

export interface AppSettings {
  theme: "dark" | "light";
  avatarsOnlineEnabled: boolean;
  gitBinaryPath: string;
}
```

Create `frontend/src/api/client.ts`:
```ts
import * as AppBindings from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";
import type {
  AliasGroup,
  AliasState,
  AnalyticsQuery,
  AppSettings,
  ContributorDetailResponse,
  DashboardResponse,
  GitStatus,
  NoiseRule,
  Repository,
  SyncProgress,
  Workspace,
} from "./types";

// Runtime bridge safely delegates to Wails generated bindings.
const b = AppBindings as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;

export const api = {
  checkGitAvailable: () => b.CheckGitAvailable() as Promise<GitStatus>,
  pickLocalDirectory: () => b.PickLocalDirectory() as Promise<string>,
  addLocalRepo: (path: string, name: string) => b.AddLocalRepo(path, name) as Promise<Repository>,
  addRemoteRepo: (url: string, name: string, token: string) =>
    b.AddRemoteRepo({ url, name, token }) as Promise<Repository>,
  updateRemoteToken: (repoId: number, token: string) => b.UpdateRemoteToken(repoId, token) as Promise<void>,
  removeRepo: (repoId: number) => b.RemoveRepo(repoId) as Promise<void>,
  listRepos: () => b.ListRepos() as Promise<Repository[]>,
  syncRepo: (repoId: number) => b.SyncRepo(repoId) as Promise<void>,
  syncRepos: (repoIds: number[]) => b.SyncRepos(repoIds) as Promise<void>,
  cancelSync: (repoId: number) => b.CancelSync(repoId) as Promise<void>,
  listBranches: (repoIds: number[]) => b.ListBranches(repoIds) as Promise<string[]>,
  listWorkspaces: () => b.ListWorkspaces() as Promise<Workspace[]>,
  saveWorkspace: (ws: Omit<Workspace, "createdAt">) => b.SaveWorkspace(ws) as Promise<Workspace>,
  deleteWorkspace: (id: number) => b.DeleteWorkspace(id) as Promise<void>,
  getDashboard: (q: AnalyticsQuery) => b.GetDashboard(q) as Promise<DashboardResponse>,
  getContributorDetail: (q: AnalyticsQuery & { authorKey: string; searchText: string }) =>
    b.GetContributorDetail(q) as Promise<ContributorDetailResponse>,
  listAliases: () => b.ListAliases() as Promise<AliasState>,
  saveAliasGroup: (g: AliasGroup) => b.SaveAliasGroup(g) as Promise<AliasGroup>,
  deleteAliasGroup: (id: number) => b.DeleteAliasGroup(id) as Promise<void>,
  importMailmap: (repoId: number) => b.ImportMailmap(repoId) as Promise<number>,
  listNoiseRules: () => b.ListNoiseRules() as Promise<NoiseRule[]>,
  saveNoiseRules: (rules: NoiseRule[]) => b.SaveNoiseRules(rules) as Promise<void>,
  resetNoiseRulesToDefault: () => b.ResetNoiseRulesToDefault() as Promise<NoiseRule[]>,
  getSettings: () => b.GetSettings() as Promise<AppSettings>,
  saveSettings: (s: AppSettings) => b.SaveSettings(s) as Promise<void>,
  exportCSV: (q: AnalyticsQuery, mode: "summary" | "commits") => b.ExportCSV(q, mode) as Promise<string>,
  exportJSON: (q: AnalyticsQuery) => b.ExportJSON(q) as Promise<string>,
  savePNGFile: (defaultName: string, dataURL: string) => b.SavePNGFile(defaultName, dataURL) as Promise<string>,
  onSyncProgress: (cb: (p: SyncProgress) => void) => {
    try {
      return EventsOn("sync:progress", cb);
    } catch {
      return () => {};
    }
  },
};
```

Create `frontend/src/utils/format.ts`:
```ts
import type { PeriodPreset } from "../api/types";

export function formatCount(n: number): string {
  return Math.trunc(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export function formatShortDate(unixSec: number): string {
  if (!unixSec) return "";
  return new Date(unixSec * 1000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatAxisMonth(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
  });
}

export function formatRelativeSync(unixSec: number | null): string {
  if (!unixSec) return "Never synced";
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || "?";
}

export function computePeriodBounds(
  preset: PeriodPreset,
  maxTs: number
): { fromUnix: number | null; toUnix: number | null } {
  if (preset === "all" || !maxTs) {
    return { fromUnix: null, toUnix: null };
  }
  const days = preset === "30d" ? 30 : preset === "3m" ? 90 : 365;
  return {
    fromUnix: Math.max(0, maxTs - days * 86400),
    toUnix: maxTs,
  };
}
```

Create `frontend/src/utils/chartOptions.ts`:
```ts
import type { EChartsOption } from "echarts";
import type { LanguageStat, MetricType, TimeBucket } from "../api/types";
import { formatAxisMonth, formatCount, formatShortDate } from "./format";

function bucketVal(b: TimeBucket, metric: MetricType): number {
  if (metric === "additions") return b.additions;
  if (metric === "deletions") return b.deletions;
  return b.commits;
}

export function buildOverviewOption(
  buckets: TimeBucket[],
  metric: MetricType,
  startPercent: number,
  endPercent: number,
  isDark: boolean
): EChartsOption {
  const gridColor = isDark ? "#21262d" : "#e5e7eb";
  const labelColor = isDark ? "#8b949e" : "#656d76";
  const barColor = isDark ? "#1f6feb" : "#0969da";
  const tooltipBg = isDark ? "#161b22" : "#ffffff";
  const borderColor = isDark ? "#30363d" : "#d0d7de";

  return {
    animationDuration: 220,
    backgroundColor: "transparent",
    grid: { top: 18, left: 16, right: 56, bottom: 72 },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      backgroundColor: tooltipBg,
      borderColor,
      textStyle: { color: isDark ? "#e6edf3" : "#1f2328", fontSize: 12 },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params : [params];
        const idx = (list[0] as { dataIndex?: number })?.dataIndex ?? 0;
        const b = buckets[idx];
        if (!b) return "";
        return `
          <div style="font-weight:600;margin-bottom:4px">${formatShortDate(b.timestamp)}</div>
          <div>Commits: <b>${formatCount(b.commits)}</b></div>
          <div style="color:#3fb950">++ ${formatCount(b.additions)}</div>
          <div style="color:#f85149">-- ${formatCount(b.deletions)}</div>
        `;
      },
    },
    xAxis: {
      type: "category",
      data: buckets.map((b) => formatAxisMonth(b.timestamp)),
      axisLine: { lineStyle: { color: gridColor } },
      axisTick: { show: false },
      axisLabel: { color: labelColor, fontSize: 11 },
      splitLine: { show: true, lineStyle: { color: gridColor, type: "dashed" } },
    },
    yAxis: {
      type: "value",
      position: "right",
      name: "Contributions",
      nameLocation: "middle",
      nameGap: 40,
      nameRotate: -90,
      nameTextStyle: { color: labelColor, fontSize: 11 },
      axisLabel: { color: labelColor, fontSize: 11 },
      splitLine: { show: true, lineStyle: { color: gridColor, type: "dashed" } },
    },
    dataZoom: [
      {
        type: "slider",
        xAxisIndex: 0,
        start: startPercent,
        end: endPercent,
        height: 36,
        bottom: 8,
        borderColor,
        backgroundColor: isDark ? "#0d1117" : "#f6f8fa",
        fillerColor: "rgba(31, 111, 235, 0.18)",
        dataBackground: {
          lineStyle: { color: barColor, width: 1 },
          areaStyle: { color: "rgba(31, 111, 235, 0.14)" },
        },
        selectedDataBackground: {
          lineStyle: { color: "#388bfd", width: 1.5 },
          areaStyle: { color: "rgba(56, 139, 253, 0.25)" },
        },
        handleStyle: { color: isDark ? "#30363d" : "#d0d7de", borderColor: labelColor },
        textStyle: { color: labelColor, fontSize: 10 },
      },
    ],
    series: [
      {
        type: "bar",
        data: buckets.map((b) => bucketVal(b, metric)),
        itemStyle: { color: barColor, borderRadius: [2, 2, 0, 0] },
        barMaxWidth: 14,
      },
    ],
  };
}

export function buildMiniChartOption(
  buckets: TimeBucket[],
  series: number[],
  sharedMaxY: number,
  metric: MetricType,
  isDark: boolean
): EChartsOption {
  const gridColor = isDark ? "#21262d" : "#e5e7eb";
  const labelColor = isDark ? "#8b949e" : "#656d76";
  const barColor = isDark ? "#1f6feb" : "#0969da";
  const tooltipBg = isDark ? "#161b22" : "#ffffff";
  const borderColor = isDark ? "#30363d" : "#d0d7de";
  const yMax = Math.max(1, sharedMaxY);

  return {
    animationDuration: 180,
    backgroundColor: "transparent",
    grid: { top: 10, left: 8, right: 44, bottom: 26 },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "shadow" },
      backgroundColor: tooltipBg,
      borderColor,
      textStyle: { color: isDark ? "#e6edf3" : "#1f2328", fontSize: 11 },
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params : [params];
        const idx = (list[0] as { dataIndex?: number })?.dataIndex ?? 0;
        const b = buckets[idx];
        const val = series[idx] ?? 0;
        if (!b) return "";
        return `<div><b>${formatShortDate(b.timestamp)}</b></div><div>${metric}: <b>${formatCount(val)}</b></div>`;
      },
    },
    xAxis: {
      type: "category",
      data: buckets.map((b) => formatAxisMonth(b.timestamp)),
      axisLine: { lineStyle: { color: gridColor } },
      axisTick: { show: false },
      axisLabel: { color: labelColor, fontSize: 10, hideOverlap: true },
      splitLine: { show: true, lineStyle: { color: gridColor, type: "dashed" } },
    },
    yAxis: {
      type: "value",
      position: "right",
      min: 0,
      max: yMax,
      splitNumber: 3,
      name: "Contributions",
      nameLocation: "middle",
      nameGap: 32,
      nameRotate: -90,
      nameTextStyle: { color: labelColor, fontSize: 10 },
      axisLabel: { color: labelColor, fontSize: 10 },
      splitLine: { show: true, lineStyle: { color: gridColor, type: "dashed" } },
    },
    series: [
      {
        type: "bar",
        data: series,
        itemStyle: { color: barColor, borderRadius: [2, 2, 0, 0] },
        barMaxWidth: 12,
      },
    ],
  };
}

export function buildLanguageChartOption(langs: LanguageStat[], isDark: boolean): EChartsOption {
  const top = langs.slice(0, 10);
  const labelColor = isDark ? "#e6edf3" : "#1f2328";
  const muted = isDark ? "#8b949e" : "#656d76";

  return {
    animationDuration: 200,
    backgroundColor: "transparent",
    grid: { top: 8, left: 96, right: 48, bottom: 16 },
    tooltip: { trigger: "axis", axisPointer: { type: "shadow" } },
    xAxis: {
      type: "value",
      axisLabel: { color: muted, fontSize: 11 },
      splitLine: { lineStyle: { color: isDark ? "#21262d" : "#e5e7eb", type: "dashed" } },
    },
    yAxis: {
      type: "category",
      inverse: true,
      data: top.map((l) => l.language),
      axisLabel: { color: labelColor, fontSize: 11 },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        type: "bar",
        data: top.map((l) => l.additions + l.deletions),
        itemStyle: { color: isDark ? "#1f6feb" : "#0969da", borderRadius: [0, 3, 3, 0] },
        barMaxWidth: 18,
      },
    ],
  };
}
```

Create `frontend/src/store/useAppStore.ts`:
```ts
import { create } from "zustand";
import { api } from "../api/client";
import type {
  AliasState,
  AnalyticsQuery,
  AppSettings,
  BranchMode,
  DashboardResponse,
  GitStatus,
  MetricType,
  NoiseRule,
  PeriodPreset,
  Repository,
  SyncProgress,
  Workspace,
} from "../api/types";
import { computePeriodBounds } from "../utils/format";

interface AppStoreState {
  gitStatus: GitStatus | null;
  settings: AppSettings;
  repos: Repository[];
  selectedRepoIds: number[];
  workspaces: Workspace[];
  branches: string[];
  aliases: AliasState | null;
  noiseRules: NoiseRule[];

  branchMode: BranchMode;
  branchName: string;
  periodPreset: PeriodPreset;
  fromUnix: number | null;
  toUnix: number | null;
  metric: MetricType;
  granularity: "auto" | "day" | "week" | "month";
  excludeMerges: boolean;
  noiseFilterEnabled: boolean;
  hideNoiseOnlyCommits: boolean;
  searchAuthor: string;

  dashboard: DashboardResponse | null;
  loadingDashboard: boolean;
  syncProgress: Record<number, SyncProgress>;
  toast: string | null;
  activeAuthorKey: string | null;

  buildQuery: () => AnalyticsQuery;
  loadInitial: () => Promise<void>;
  refreshRepos: () => Promise<void>;
  refreshDashboard: () => Promise<void>;
  toggleRepoSelection: (repoId: number) => void;
  selectOnlyRepo: (repoId: number) => void;
  selectWorkspace: (ws: Workspace) => void;
  setBranchFilter: (mode: BranchMode, name?: string) => void;
  setPeriodPreset: (preset: PeriodPreset) => void;
  setBrushRange: (fromUnix: number | null, toUnix: number | null) => void;
  setMetric: (metric: MetricType) => void;
  setExcludeMerges: (v: boolean) => void;
  setNoiseFilterEnabled: (v: boolean) => void;
  setHideNoiseOnlyCommits: (v: boolean) => void;
  setSearchAuthor: (s: string) => void;
  setActiveAuthorKey: (key: string | null) => void;
  setToast: (msg: string | null) => void;
  handleSyncProgress: (p: SyncProgress) => void;
  applyTheme: (theme: "dark" | "light") => void;
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  gitStatus: null,
  settings: { theme: "dark", avatarsOnlineEnabled: false, gitBinaryPath: "" },
  repos: [],
  selectedRepoIds: [],
  workspaces: [],
  branches: [],
  aliases: null,
  noiseRules: [],

  branchMode: "default",
  branchName: "",
  periodPreset: "all",
  fromUnix: null,
  toUnix: null,
  metric: "commits",
  granularity: "auto",
  excludeMerges: true,
  noiseFilterEnabled: true,
  hideNoiseOnlyCommits: false,
  searchAuthor: "",

  dashboard: null,
  loadingDashboard: false,
  syncProgress: {},
  toast: null,
  activeAuthorKey: null,

  buildQuery: () => {
    const s = get();
    return {
      repoIds: s.selectedRepoIds,
      branchMode: s.branchMode,
      branchName: s.branchName,
      excludeMerges: s.excludeMerges,
      fromUnix: s.fromUnix,
      toUnix: s.toUnix,
      metric: s.metric,
      granularity: s.granularity,
      noiseFilterEnabled: s.noiseFilterEnabled,
      hideNoiseOnlyCommits: s.hideNoiseOnlyCommits,
      searchAuthor: s.searchAuthor,
    };
  },

  applyTheme: (theme) => {
    const root = document.documentElement;
    root.classList.remove("dark", "light");
    root.classList.add(theme);
  },

  loadInitial: async () => {
    const [gitStatus, settings, repos, workspaces, aliases, noiseRules] = await Promise.all([
      api.checkGitAvailable(),
      api.getSettings(),
      api.listRepos(),
      api.listWorkspaces(),
      api.listAliases(),
      api.listNoiseRules(),
    ]);
    get().applyTheme(settings.theme);
    const selected = repos.length > 0 ? [repos[0].id] : [];
    const branches = selected.length > 0 ? await api.listBranches(selected) : [];
    set({ gitStatus, settings, repos, selectedRepoIds: selected, workspaces, branches, aliases, noiseRules });
    if (selected.length > 0) {
      await get().refreshDashboard();
    }
  },

  refreshRepos: async () => {
    const [repos, workspaces, aliases] = await Promise.all([
      api.listRepos(),
      api.listWorkspaces(),
      api.listAliases(),
    ]);
    const validIds = new Set(repos.map((r) => r.id));
    let selected = get().selectedRepoIds.filter((id) => validIds.has(id));
    if (selected.length === 0 && repos.length > 0) {
      selected = [repos[0].id];
    }
    const branches = selected.length > 0 ? await api.listBranches(selected) : [];
    set({ repos, workspaces, aliases, selectedRepoIds: selected, branches });
  },

  refreshDashboard: async () => {
    const q = get().buildQuery();
    if (q.repoIds.length === 0) {
      set({ dashboard: null });
      return;
    }
    set({ loadingDashboard: true });
    try {
      const dashboard = await api.getDashboard(q);
      set({ dashboard, loadingDashboard: false });
    } catch (err) {
      set({ loadingDashboard: false, toast: String(err) });
    }
  },

  toggleRepoSelection: (repoId) => {
    const cur = get().selectedRepoIds;
    const next = cur.includes(repoId) ? cur.filter((id) => id !== repoId) : [...cur, repoId];
    set({ selectedRepoIds: next, branchMode: "default", branchName: "", fromUnix: null, toUnix: null, periodPreset: "all" });
    if (next.length > 0) {
      void api.listBranches(next).then((branches) => set({ branches }));
    } else {
      set({ branches: [], dashboard: null });
    }
    void get().refreshDashboard();
  },

  selectOnlyRepo: (repoId) => {
    set({ selectedRepoIds: [repoId], branchMode: "default", branchName: "", fromUnix: null, toUnix: null, periodPreset: "all" });
    void api.listBranches([repoId]).then((branches) => set({ branches }));
    void get().refreshDashboard();
  },

  selectWorkspace: (ws) => {
    set({ selectedRepoIds: ws.repoIds, branchMode: "default", branchName: "", fromUnix: null, toUnix: null, periodPreset: "all" });
    void api.listBranches(ws.repoIds).then((branches) => set({ branches }));
    void get().refreshDashboard();
  },

  setBranchFilter: (mode, name = "") => {
    set({ branchMode: mode, branchName: name });
    void get().refreshDashboard();
  },

  setPeriodPreset: (preset) => {
    const maxTs = get().dashboard?.maxTimestamp ?? Math.floor(Date.now() / 1000);
    const { fromUnix, toUnix } = computePeriodBounds(preset, maxTs);
    set({ periodPreset: preset, fromUnix, toUnix });
    void get().refreshDashboard();
  },

  setBrushRange: (fromUnix, toUnix) => {
    set({ periodPreset: fromUnix === null && toUnix === null ? "all" : "custom", fromUnix, toUnix });
    void get().refreshDashboard();
  },

  setMetric: (metric) => {
    set({ metric });
    void get().refreshDashboard();
  },

  setExcludeMerges: (excludeMerges) => {
    set({ excludeMerges });
    void get().refreshDashboard();
  },

  setNoiseFilterEnabled: (noiseFilterEnabled) => {
    set({ noiseFilterEnabled });
    void get().refreshDashboard();
  },

  setHideNoiseOnlyCommits: (hideNoiseOnlyCommits) => {
    set({ hideNoiseOnlyCommits });
    void get().refreshDashboard();
  },

  setSearchAuthor: (searchAuthor) => {
    set({ searchAuthor });
    void get().refreshDashboard();
  },

  setActiveAuthorKey: (activeAuthorKey) => set({ activeAuthorKey }),
  setToast: (toast) => set({ toast }),

  handleSyncProgress: (p) => {
    set((state) => ({ syncProgress: { ...state.syncProgress, [p.repoId]: p } }));
    if (p.stage === "done" || p.stage === "error" || p.stage === "cancelled") {
      void get().refreshRepos().then(() => get().refreshDashboard());
    }
  },
}));
```

- [ ] **Step 4: Run Vitest to verify tests pass**

Run: `Set-Location E:\Projects\GitCheckCommits\frontend; npm test`
Expected: PASS (all unit tests green).

- [ ] **Step 5: Commit**

Run:
```powershell
git add frontend/src/api frontend/src/utils frontend/src/store
git commit -m "feat: add frontend Wails API client, Zustand store, and ECharts option builders"
```

---

### Task 10: Main Dashboard UI — Sidebar, Filter Header, Overview Chart (`dataZoom`) & Contributor Cards

**Files:**
- Create: `frontend/src/components/charts/EChartBox.tsx`
- Create: `frontend/src/components/charts/OverviewChart.tsx`
- Create: `frontend/src/components/charts/ContributorMiniChart.tsx`
- Create: `frontend/src/components/charts/LanguageChart.tsx`
- Create: `frontend/src/components/sidebar/Sidebar.tsx`
- Create: `frontend/src/components/dashboard/FilterHeader.tsx`
- Create: `frontend/src/components/dashboard/OverviewCard.tsx`
- Create: `frontend/src/components/dashboard/ContributorCard.tsx`
- Create: `frontend/src/components/dashboard/ContributorGrid.tsx`

**Interfaces:**
- Consumes: `useAppStore`, `api`, `chartOptions`, `format`.
- Produces: Complete GitHub Contributors main dashboard components ready to mount in `App.tsx`.

- [ ] **Step 1: Implement ECharts wrapper and chart components (`EChartBox`, `OverviewChart`, `ContributorMiniChart`, `LanguageChart`)**

Create `frontend/src/components/charts/EChartBox.tsx`:
```tsx
import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";

interface EChartBoxProps {
  option: EChartsOption;
  className?: string;
  onDataZoom?: (startPercent: number, endPercent: number) => void;
  onInstance?: (inst: echarts.ECharts | null) => void;
}

export function EChartBox({ option, className = "w-full h-64", onDataZoom, onInstance }: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);
  const zoomCbRef = useRef(onDataZoom);
  zoomCbRef.current = onDataZoom;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: "canvas" });
    instanceRef.current = chart;
    onInstance?.(chart);

    const handleZoom = (evt: unknown) => {
      const e = evt as { start?: number; end?: number; batch?: Array<{ start: number; end: number }> };
      const start = e.batch?.[0]?.start ?? e.start;
      const end = e.batch?.[0]?.end ?? e.end;
      if (typeof start === "number" && typeof end === "number") {
        zoomCbRef.current?.(start, end);
      }
    };
    chart.on("datazoom", handleZoom);

    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.off("datazoom", handleZoom);
      chart.dispose();
      instanceRef.current = null;
      onInstance?.(null);
    };
  }, []);

  useEffect(() => {
    instanceRef.current?.setOption(option, { notMerge: true });
  }, [option]);

  return <div ref={containerRef} className={className} />;
}
```

Create `frontend/src/components/charts/OverviewChart.tsx`:
```tsx
import { useMemo, useRef } from "react";
import type * as echarts from "echarts";
import type { MetricType, TimeBucket } from "../../api/types";
import { buildOverviewOption } from "../../utils/chartOptions";
import { EChartBox } from "./EChartBox";

interface OverviewChartProps {
  buckets: TimeBucket[];
  metric: MetricType;
  windowStart: number;
  windowEnd: number;
  isDark: boolean;
  onRangeChange: (fromUnix: number | null, toUnix: number | null) => void;
  onInstance?: (inst: echarts.ECharts | null) => void;
}

export function OverviewChart({
  buckets,
  metric,
  windowStart,
  windowEnd,
  isDark,
  onRangeChange,
  onInstance,
}: OverviewChartProps) {
  const timerRef = useRef<number | null>(null);

  const { startPct, endPct } = useMemo(() => {
    if (buckets.length <= 1) return { startPct: 0, endPct: 100 };
    const min = buckets[0].timestamp;
    const max = buckets[buckets.length - 1].timestamp;
    if (max <= min) return { startPct: 0, endPct: 100 };
    const sp = Math.max(0, Math.min(100, ((windowStart - min) / (max - min)) * 100));
    const ep = Math.max(sp, Math.min(100, ((windowEnd - min) / (max - min)) * 100));
    return { startPct: sp, endPct: ep };
  }, [buckets, windowStart, windowEnd]);

  const option = useMemo(
    () => buildOverviewOption(buckets, metric, startPct, endPct, isDark),
    [buckets, metric, startPct, endPct, isDark]
  );

  const handleZoom = (sPct: number, ePct: number) => {
    if (buckets.length === 0) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      if (sPct <= 0.5 && ePct >= 99.5) {
        onRangeChange(null, null);
        return;
      }
      const sIdx = Math.max(0, Math.min(buckets.length - 1, Math.floor((sPct / 100) * (buckets.length - 1))));
      const eIdx = Math.max(sIdx, Math.min(buckets.length - 1, Math.ceil((ePct / 100) * (buckets.length - 1))));
      // Include the entire end bucket (+7d buffer handled cleanly by next bucket - 1s)
      const endTs = eIdx + 1 < buckets.length ? buckets[eIdx + 1].timestamp - 1 : buckets[eIdx].timestamp + 7 * 86400;
      onRangeChange(buckets[sIdx].timestamp, endTs);
    }, 110);
  };

  return <EChartBox option={option} className="w-full h-[270px]" onDataZoom={handleZoom} onInstance={onInstance} />;
}
```

Create `frontend/src/components/charts/ContributorMiniChart.tsx`:
```tsx
import { useMemo } from "react";
import type { MetricType, TimeBucket } from "../../api/types";
import { buildMiniChartOption } from "../../utils/chartOptions";
import { EChartBox } from "./EChartBox";

interface Props {
  buckets: TimeBucket[];
  series: number[];
  sharedMaxY: number;
  metric: MetricType;
  isDark: boolean;
}

export function ContributorMiniChart({ buckets, series, sharedMaxY, metric, isDark }: Props) {
  const option = useMemo(
    () => buildMiniChartOption(buckets, series, sharedMaxY, metric, isDark),
    [buckets, series, sharedMaxY, metric, isDark]
  );
  return <EChartBox option={option} className="w-full h-[150px]" />;
}
```

Create `frontend/src/components/charts/LanguageChart.tsx`:
```tsx
import { useMemo } from "react";
import type { LanguageStat } from "../../api/types";
import { buildLanguageChartOption } from "../../utils/chartOptions";
import { EChartBox } from "./EChartBox";

export function LanguageChart({ langs, isDark }: { langs: LanguageStat[]; isDark: boolean }) {
  const option = useMemo(() => buildLanguageChartOption(langs, isDark), [langs, isDark]);
  return <EChartBox option={option} className="w-full h-[240px]" />;
}
```

- [ ] **Step 2: Implement `Sidebar.tsx`, `FilterHeader.tsx`, `OverviewCard.tsx`, `ContributorCard.tsx`, and `ContributorGrid.tsx`**

Create `frontend/src/components/sidebar/Sidebar.tsx`:
```tsx
import { useState } from "react";
import {
  FolderPlus,
  Globe,
  RefreshCw,
  Trash2,
  Users,
  Filter,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  XCircle,
  Layers,
} from "lucide-react";
import { api } from "../../api/client";
import { useAppStore } from "../../store/useAppStore";
import { formatRelativeSync } from "../../utils/format";

interface SidebarProps {
  onOpenAddRemote: () => void;
  onOpenAliases: () => void;
  onOpenNoise: () => void;
  onOpenSettings: () => void;
}

export function Sidebar({ onOpenAddRemote, onOpenAliases, onOpenNoise, onOpenSettings }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [wsName, setWsName] = useState("");
  const {
    repos,
    selectedRepoIds,
    workspaces,
    aliases,
    syncProgress,
    toggleRepoSelection,
    selectWorkspace,
    refreshRepos,
    refreshDashboard,
    setToast,
  } = useAppStore();

  const handleAddLocal = async () => {
    try {
      const dir = await api.pickLocalDirectory();
      if (!dir) return;
      const added = await api.addLocalRepo(dir, "");
      await refreshRepos();
      useAppStore.getState().selectOnlyRepo(added.id);
      void api.syncRepo(added.id);
    } catch (err) {
      setToast(String(err));
    }
  };

  const handleSaveWorkspace = async () => {
    if (!wsName.trim() || selectedRepoIds.length === 0) return;
    try {
      await api.saveWorkspace({ id: 0, name: wsName.trim(), repoIds: selectedRepoIds });
      setWsName("");
      await refreshRepos();
    } catch (err) {
      setToast(String(err));
    }
  };

  const handleRemoveRepo = async (repoId: number) => {
    try {
      await api.removeRepo(repoId);
      await refreshRepos();
      await refreshDashboard();
    } catch (err) {
      setToast(String(err));
    }
  };

  if (collapsed) {
    return (
      <aside className="w-12 border-r border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col items-center py-3 gap-3 shrink-0">
        <button onClick={() => setCollapsed(false)} title="Expand sidebar" className="p-2 rounded hover:bg-[var(--bg-elevated)]">
          <PanelLeftOpen className="w-4 h-4" />
        </button>
        <button onClick={handleAddLocal} title="Add local repo" className="p-2 rounded hover:bg-[var(--bg-elevated)]">
          <FolderPlus className="w-4 h-4" />
        </button>
        <button onClick={onOpenAddRemote} title="Add remote URL" className="p-2 rounded hover:bg-[var(--bg-elevated)]">
          <Globe className="w-4 h-4" />
        </button>
      </aside>
    );
  }

  const suggestionCount = aliases?.suggestions?.length ?? 0;

  return (
    <aside className="w-64 border-r border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col shrink-0">
      <div className="px-3 py-3 border-b border-[var(--border-default)] flex items-center justify-between">
        <span className="font-semibold text-sm tracking-tight">GitCheckCommits</span>
        <button onClick={() => setCollapsed(true)} className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]">
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3 flex gap-2 border-b border-[var(--border-default)]">
        <button
          onClick={handleAddLocal}
          className="flex-1 flex items-center justify-center gap-1.5 text-xs font-medium py-1.5 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-elevated)] hover:border-[#8b949e]"
        >
          <FolderPlus className="w-3.5 h-3.5" /> Local
        </button>
        <button
          onClick={onOpenAddRemote}
          className="flex-1 flex items-center justify-center gap-1.5 text-xs font-medium py-1.5 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-elevated)] hover:border-[#8b949e]"
        >
          <Globe className="w-3.5 h-3.5" /> Remote
        </button>
      </div>

      {workspaces.length > 0 && (
        <div className="px-3 py-2 border-b border-[var(--border-default)]">
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] mb-1.5 flex items-center gap-1">
            <Layers className="w-3 h-3" /> Workspaces
          </div>
          <div className="flex flex-wrap gap-1">
            {workspaces.map((ws) => (
              <span
                key={ws.id}
                className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border border-[var(--border-default)] hover:border-[#58a6ff]"
              >
                <button onClick={() => selectWorkspace(ws)}>
                  {ws.name} ({ws.repoIds.length})
                </button>
                <button
                  onClick={async (e) => {
                    e.stopPropagation();
                    await api.deleteWorkspace(ws.id);
                    await refreshRepos();
                  }}
                  title="Delete workspace"
                  className="text-[var(--text-muted)] hover:text-[#f85149]"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1">
        <div className="px-1 text-[11px] uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between">
          <span>Repositories ({repos.length})</span>
          {selectedRepoIds.length > 0 && (
            <button
              onClick={() => void api.syncRepos(selectedRepoIds)}
              className="text-[11px] text-[#58a6ff] hover:underline flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" /> Sync
            </button>
          )}
        </div>

        {repos.map((r) => {
          const checked = selectedRepoIds.includes(r.id);
          const prog = syncProgress[r.id];
          const busy = prog && ["cloning", "fetching", "indexing"].includes(prog.stage);
          return (
            <div
              key={r.id}
              className={`group rounded-md px-2 py-1.5 border ${
                checked ? "border-[#1f6feb]/70 bg-[#1f6feb]/10" : "border-transparent hover:bg-[var(--bg-elevated)]/60"
              }`}
            >
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleRepoSelection(r.id)}
                  className="accent-[#1f6feb] rounded"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium truncate">{r.name}</div>
                  <div className="text-[10px] text-[var(--text-muted)] truncate">
                    {r.sourceType === "remote" ? "Remote" : "Local"} • {formatRelativeSync(r.lastSyncedAt)}
                  </div>
                </div>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100">
                  {busy ? (
                    <button onClick={() => void api.cancelSync(r.id)} title="Cancel sync" className="text-[#f85149]">
                      <XCircle className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button onClick={() => void api.syncRepo(r.id)} title="Sync" className="text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button onClick={() => void handleRemoveRepo(r.id)} title="Remove" className="text-[var(--text-muted)] hover:text-[#f85149]">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {busy && (
                <div className="mt-1 text-[10px] text-[#58a6ff] truncate">{prog.message}</div>
              )}
              {r.lastError && !busy && (
                <div className="mt-1 flex items-center justify-between gap-1 text-[10px] text-[#f85149]">
                  <span className="truncate" title={r.lastError}>{r.lastError}</span>
                  {r.sourceType === "remote" && (
                    <button
                      onClick={async () => {
                        const tok = window.prompt(`Enter Personal Access Token for ${r.name} (leave blank to clear):`);
                        if (tok === null) return;
                        await api.updateRemoteToken(r.id, tok.trim());
                        void api.syncRepo(r.id);
                      }}
                      className="shrink-0 underline text-[#58a6ff]"
                    >
                      Token
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {selectedRepoIds.length > 1 && (
          <div className="pt-2 px-1 flex gap-1">
            <input
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              placeholder="Save group as..."
              className="flex-1 text-xs px-2 py-1 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)]"
            />
            <button onClick={handleSaveWorkspace} className="text-xs px-2 py-1 rounded bg-[#238636] text-white">
              Save
            </button>
          </div>
        )}
      </div>

      <div className="p-2 border-t border-[var(--border-default)] space-y-1 text-xs">
        <button onClick={onOpenAliases} className="w-full flex items-center justify-between px-2 py-1.5 rounded hover:bg-[var(--bg-elevated)]">
          <span className="flex items-center gap-2"><Users className="w-3.5 h-3.5" /> Author Aliases</span>
          {suggestionCount > 0 && (
            <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-[#1f6feb] text-white">{suggestionCount}</span>
          )}
        </button>
        <button onClick={onOpenNoise} className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-[var(--bg-elevated)]">
          <Filter className="w-3.5 h-3.5" /> Noise Filter
        </button>
        <button onClick={onOpenSettings} className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-[var(--bg-elevated)]">
          <Settings className="w-3.5 h-3.5" /> Settings
        </button>
      </div>
    </aside>
  );
}
```

Create `frontend/src/components/dashboard/FilterHeader.tsx`:
```tsx
import { Download, Filter } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import type { MetricType, PeriodPreset } from "../../api/types";

export function FilterHeader({ onOpenExport, onOpenNoise }: { onOpenExport: () => void; onOpenNoise: () => void }) {
  const {
    branches,
    branchMode,
    branchName,
    periodPreset,
    metric,
    excludeMerges,
    noiseFilterEnabled,
    dashboard,
    setBranchFilter,
    setPeriodPreset,
    setMetric,
    setExcludeMerges,
    setNoiseFilterEnabled,
  } = useAppStore();

  const granLabel =
    dashboard?.resolvedGranularity === "day"
      ? "day"
      : dashboard?.resolvedGranularity === "month"
      ? "month"
      : "week";
  const branchLabel = branchMode === "all" ? "all branches" : branchMode === "specific" ? branchName : "default branch";

  return (
    <header className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[var(--border-default)]">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Contributors</h1>
        <p className="text-xs text-[var(--text-muted)] mt-1">
          Contributions per {granLabel} to {branchLabel}
          {excludeMerges ? ", excluding merge commits" : ", including merge commits"}
          {noiseFilterEnabled && dashboard?.noiseImpact?.activeRulesCount
            ? ` • ${dashboard.noiseImpact.activeRulesCount} noise rules active`
            : ""}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <select
          value={branchMode === "specific" ? `specific:${branchName}` : branchMode}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "default" || v === "all") setBranchFilter(v);
            else setBranchFilter("specific", v.replace("specific:", ""));
          }}
          className="px-2.5 py-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-default)]"
        >
          <option value="default">Branch: Default</option>
          <option value="all">Branch: All</option>
          {branches.map((b) => (
            <option key={b} value={`specific:${b}`}>
              Branch: {b}
            </option>
          ))}
        </select>

        <select
          value={periodPreset}
          onChange={(e) => setPeriodPreset(e.target.value as PeriodPreset)}
          className="px-2.5 py-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-default)]"
        >
          <option value="all">Period: All</option>
          <option value="30d">Period: Last 30 days</option>
          <option value="3m">Period: Last 3 months</option>
          <option value="1y">Period: Last year</option>
          {periodPreset === "custom" && <option value="custom">Period: Custom</option>}
        </select>

        <select
          value={metric}
          onChange={(e) => setMetric(e.target.value as MetricType)}
          className="px-2.5 py-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-default)]"
        >
          <option value="commits">Contributions: Commits</option>
          <option value="additions">Contributions: Additions</option>
          <option value="deletions">Contributions: Deletions</option>
        </select>

        <label className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-default)] cursor-pointer">
          <input
            type="checkbox"
            checked={excludeMerges}
            onChange={(e) => setExcludeMerges(e.target.checked)}
            className="accent-[#1f6feb]"
          />
          <span>No merges</span>
        </label>

        <div className="flex items-center rounded-md bg-[var(--bg-elevated)] border border-[var(--border-default)]">
          <label className="flex items-center gap-1.5 px-2.5 py-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={noiseFilterEnabled}
              onChange={(e) => setNoiseFilterEnabled(e.target.checked)}
              className="accent-[#1f6feb]"
            />
            <span>Noise filter</span>
          </label>
          <button
            onClick={onOpenNoise}
            title="Configure noise rules"
            className="px-2 py-1.5 border-l border-[var(--border-default)] hover:bg-[var(--bg-surface)]"
          >
            <Filter className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          onClick={onOpenExport}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#238636] hover:bg-[#2ea043] text-white font-medium"
        >
          <Download className="w-3.5 h-3.5" /> Export
        </button>
      </div>
    </header>
  );
}
```

Create `frontend/src/components/dashboard/OverviewCard.tsx`:
```tsx
import type * as echarts from "echarts";
import { useAppStore } from "../../store/useAppStore";
import { formatShortDate } from "../../utils/format";
import { OverviewChart } from "../charts/OverviewChart";

export function OverviewCard({ onChartInstance }: { onChartInstance?: (inst: echarts.ECharts | null) => void }) {
  const { dashboard, metric, settings, setBrushRange } = useAppStore();
  if (!dashboard) return null;

  const title =
    metric === "additions" ? "Additions over time" : metric === "deletions" ? "Deletions over time" : "Commits over time";
  const granPrefix =
    dashboard.resolvedGranularity === "day" ? "Daily" : dashboard.resolvedGranularity === "month" ? "Monthly" : "Weekly";

  return (
    <section className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] p-4">
      <div className="flex items-baseline justify-between mb-2">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          <p className="text-xs text-[var(--text-muted)]">
            {granPrefix} from {formatShortDate(dashboard.windowStart)} to {formatShortDate(dashboard.windowEnd)}
          </p>
        </div>
      </div>

      <OverviewChart
        buckets={dashboard.fullTimeline}
        metric={metric}
        windowStart={dashboard.windowStart}
        windowEnd={dashboard.windowEnd}
        isDark={settings.theme === "dark"}
        onRangeChange={setBrushRange}
        onInstance={onChartInstance}
      />
    </section>
  );
}
```

Create `frontend/src/components/dashboard/ContributorCard.tsx`:
```tsx
import { useRef, useState } from "react";
import { toPng } from "html-to-image";
import { MoreHorizontal } from "lucide-react";
import type { ContributorSummary, MetricType, TimeBucket } from "../../api/types";
import { api } from "../../api/client";
import { formatCount, getInitials } from "../../utils/format";
import { ContributorMiniChart } from "../charts/ContributorMiniChart";

interface Props {
  contributor: ContributorSummary;
  buckets: TimeBucket[];
  sharedMaxY: number;
  metric: MetricType;
  isDark: boolean;
  avatarsOnline: boolean;
  multiRepo: boolean;
  onSelect: () => void;
  onMergeAlias: () => void;
}

function githubAvatarURL(email: string): string | null {
  const m = email.match(/^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$/i);
  return m ? `https://github.com/${encodeURIComponent(m[1])}.png?size=72` : null;
}

export function ContributorCard({
  contributor,
  buckets,
  sharedMaxY,
  metric,
  isDark,
  avatarsOnline,
  multiRepo,
  onSelect,
  onMergeAlias,
}: Props) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const avatarUrl = avatarsOnline && !imgFailed ? githubAvatarURL(contributor.primaryEmail) : null;

  const handleSaveCardPNG = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setMenuOpen(false);
    if (!cardRef.current) return;
    const dataUrl = await toPng(cardRef.current, { backgroundColor: isDark ? "#0d1117" : "#ffffff" });
    await api.savePNGFile(`${contributor.displayName.replace(/\s+/g, "_")}.png`, dataUrl);
  };

  return (
    <article
      ref={cardRef}
      onClick={onSelect}
      className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[#58a6ff]/70 transition-colors p-4 cursor-pointer"
    >
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex items-center gap-3 min-w-0">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={contributor.displayName}
              onError={() => setImgFailed(true)}
              className="w-9 h-9 rounded-full object-cover shrink-0 border border-[var(--border-default)]"
            />
          ) : (
            <div
              style={{ backgroundColor: contributor.avatarColor }}
              className="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
            >
              {getInitials(contributor.displayName)}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#58a6ff] truncate">{contributor.displayName}</div>
            <div className="text-xs flex flex-wrap items-center gap-2 mt-0.5">
              <span className="text-[var(--text-muted)]">{formatCount(contributor.commits)} commits</span>
              <span className="text-[var(--stat-add)] font-medium">{formatCount(contributor.additions)} ++</span>
              <span className="text-[var(--stat-del)] font-medium">{formatCount(contributor.deletions)} --</span>
            </div>
          </div>
        </div>

        <div className="relative flex items-center gap-1.5 shrink-0">
          <span className="text-xs font-medium px-2 py-0.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)]">
            #{contributor.rank}
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((o) => !o);
            }}
            title="Card actions"
            className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          {menuOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute right-0 top-7 z-20 w-40 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-lg py-1 text-xs"
            >
              <button
                onClick={() => {
                  setMenuOpen(false);
                  onSelect();
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[var(--bg-elevated)]"
              >
                View details
              </button>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  onMergeAlias();
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[var(--bg-elevated)]"
              >
                Merge alias
              </button>
              <button onClick={handleSaveCardPNG} className="w-full text-left px-3 py-1.5 hover:bg-[var(--bg-elevated)]">
                Export card PNG
              </button>
            </div>
          )}
        </div>
      </div>

      {multiRepo && contributor.repoBreakdown.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {contributor.repoBreakdown.map((rb) => (
            <span
              key={rb.repoId}
              className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-muted)]"
            >
              {rb.repoName}: {rb.commits}
            </span>
          ))}
        </div>
      )}

      <ContributorMiniChart
        buckets={buckets}
        series={contributor.series}
        sharedMaxY={sharedMaxY}
        metric={metric}
        isDark={isDark}
      />
    </article>
  );
}
```

Create `frontend/src/components/dashboard/ContributorGrid.tsx`:
```tsx
import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { useAppStore } from "../../store/useAppStore";
import { formatCount } from "../../utils/format";
import { ContributorCard } from "./ContributorCard";

const PAGE_SIZE = 30;

export function ContributorGrid({ onOpenAliases }: { onOpenAliases: () => void }) {
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const {
    dashboard,
    metric,
    settings,
    selectedRepoIds,
    searchAuthor,
    setSearchAuthor,
    setActiveAuthorKey,
  } = useAppStore();

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [selectedRepoIds, searchAuthor]);

  if (!dashboard) return null;

  const shown = dashboard.contributors.slice(0, visibleCount);
  const remaining = dashboard.contributors.length - shown.length;

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-3">
          <span>
            <b className="text-[var(--text-primary)]">{dashboard.contributors.length}</b> contributors
          </span>
          <span>
            <b className="text-[var(--text-primary)]">{formatCount(dashboard.totalCommits)}</b> commits
          </span>
          <span className="text-[var(--stat-add)] font-medium">{formatCount(dashboard.totalAdditions)} ++</span>
          <span className="text-[var(--stat-del)] font-medium">{formatCount(dashboard.totalDeletions)} --</span>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-[var(--text-muted)]" />
          <input
            value={searchAuthor}
            onChange={(e) => setSearchAuthor(e.target.value)}
            placeholder="Filter contributors..."
            className="pl-8 pr-3 py-1 text-xs rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)] w-56"
          />
        </div>
      </div>

      {shown.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[var(--border-default)] p-10 text-center text-sm text-[var(--text-muted)]">
          No contributions found in the selected range or filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {shown.map((c) => (
            <ContributorCard
              key={c.key}
              contributor={c}
              buckets={dashboard.windowBuckets}
              sharedMaxY={dashboard.sharedMaxY}
              metric={metric}
              isDark={settings.theme === "dark"}
              avatarsOnline={settings.avatarsOnlineEnabled}
              multiRepo={selectedRepoIds.length > 1}
              onSelect={() => setActiveAuthorKey(c.key)}
              onMergeAlias={onOpenAliases}
            />
          ))}
        </div>
      )}

      {remaining > 0 && (
        <div className="text-center pt-2">
          <button
            onClick={() => setVisibleCount((v) => v + PAGE_SIZE)}
            className="px-4 py-1.5 text-xs rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-elevated)]"
          >
            Show more ({remaining} remaining)
          </button>
        </div>
      )}
    </section>
  );
}
```

- [ ] **Step 3: Type-check and run frontend tests**

Run: `Set-Location E:\Projects\GitCheckCommits\frontend; npm test; npm run build`
Expected: `tsc --noEmit`, `vite build`, and Vitest all pass.

- [ ] **Step 4: Commit**

Run:
```powershell
git add frontend/src/components/charts frontend/src/components/sidebar frontend/src/components/dashboard
git commit -m "feat: add GitHub Contributors dashboard UI with synchronized brush chart and contributor cards"
```

---

### Task 11: Secondary Views — Contributor Drill-Down Drawer, Modals & Root `App.tsx` Wiring

**Files:**
- Create: `frontend/src/components/drilldown/ContributorDrawer.tsx`
- Create: `frontend/src/components/modals/AddRemoteModal.tsx`
- Create: `frontend/src/components/modals/AliasManagerModal.tsx`
- Create: `frontend/src/components/modals/NoiseFilterModal.tsx`
- Create: `frontend/src/components/modals/ExportModal.tsx`
- Create: `frontend/src/components/modals/SettingsModal.tsx`
- Modify: `frontend/src/App.tsx`
- Modify: `frontend/src/App.test.tsx`

**Interfaces:**
- Consumes: `useAppStore`, `api`, all dashboard/chart components, `html-to-image`.
- Produces: Complete end-to-end interactive desktop UI covering every spec requirement.

- [ ] **Step 1: Implement `ContributorDrawer.tsx` (Commits, Files & Dirs, Languages)**

Create `frontend/src/components/drilldown/ContributorDrawer.tsx`:
```tsx
import { useEffect, useState } from "react";
import { X, ChevronDown, ChevronRight, Search } from "lucide-react";
import { api } from "../../api/client";
import type { ContributorDetailResponse } from "../../api/types";
import { useAppStore } from "../../store/useAppStore";
import { formatCount, formatShortDate, getInitials } from "../../utils/format";
import { LanguageChart } from "../charts/LanguageChart";

export function ContributorDrawer() {
  const { activeAuthorKey, setActiveAuthorKey, buildQuery, settings, dashboard } = useAppStore();
  const [tab, setTab] = useState<"commits" | "files" | "languages">("commits");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [detail, setDetail] = useState<ContributorDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setSearch("");
    setExpanded({});
  }, [activeAuthorKey]);

  useEffect(() => {
    if (!activeAuthorKey) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    api
      .getContributorDetail({ ...buildQuery(), authorKey: activeAuthorKey, searchText: search })
      .then((res) => {
        if (!cancelled) {
          setDetail(res);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeAuthorKey, search, dashboard]);

  if (!activeAuthorKey) return null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50" onClick={() => setActiveAuthorKey(null)}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl h-full bg-[var(--bg-canvas)] border-l border-[var(--border-default)] flex flex-col shadow-2xl"
      >
        <div className="p-4 border-b border-[var(--border-default)] flex items-start justify-between gap-3">
          {detail ? (
            <div className="flex items-center gap-3">
              <div
                style={{ backgroundColor: detail.summary.avatarColor }}
                className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-sm"
              >
                {getInitials(detail.summary.displayName)}
              </div>
              <div>
                <h2 className="text-base font-semibold">{detail.summary.displayName}</h2>
                <div className="text-xs text-[var(--text-muted)]">{detail.summary.primaryEmail}</div>
                <div className="text-xs flex gap-3 mt-1">
                  <span>{formatCount(detail.summary.commits)} commits</span>
                  <span className="text-[var(--stat-add)]">{formatCount(detail.summary.additions)} ++</span>
                  <span className="text-[var(--stat-del)]">{formatCount(detail.summary.deletions)} --</span>
                </div>
                {detail.summary.repoBreakdown.length > 1 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {detail.summary.repoBreakdown.map((rb) => (
                      <span
                        key={rb.repoId}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-muted)]"
                      >
                        {rb.repoName}: {rb.commits} commits (+{formatCount(rb.additions)} / -{formatCount(rb.deletions)})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="text-sm text-[var(--text-muted)]">Loading contributor...</div>
          )}
          <button onClick={() => setActiveAuthorKey(null)} className="p-1.5 rounded hover:bg-[var(--bg-elevated)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 border-b border-[var(--border-default)] flex gap-4 text-xs">
          {(["commits", "files", "languages"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`py-2.5 border-b-2 capitalize font-medium ${
                tab === t ? "border-[#1f6feb] text-[var(--text-primary)]" : "border-transparent text-[var(--text-muted)]"
              }`}
            >
              {t === "files" ? "Files & Directories" : t}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {loading && <div className="text-xs text-[var(--text-muted)]">Loading...</div>}

          {!loading && detail && tab === "commits" && (
            <div className="space-y-3">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-[var(--text-muted)]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search commit message or SHA..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-md bg-[var(--bg-surface)] border border-[var(--border-default)]"
                />
              </div>

              <div className="divide-y divide-[var(--border-default)] border border-[var(--border-default)] rounded-md">
                {detail.commits.map((c) => {
                  const key = `${c.repoId}:${c.sha}`;
                  const isOpen = !!expanded[key];
                  return (
                    <div key={key} className="p-2.5 text-xs">
                      <div
                        onClick={() => setExpanded((e) => ({ ...e, [key]: !e[key] }))}
                        className="flex items-start justify-between gap-2 cursor-pointer"
                      >
                        <div className="flex items-start gap-1.5 min-w-0">
                          {isOpen ? <ChevronDown className="w-3.5 h-3.5 mt-0.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 mt-0.5 shrink-0" />}
                          <div className="min-w-0">
                            <div className="font-medium break-words">{c.subject}</div>
                            <div className="text-[11px] text-[var(--text-muted)] mt-0.5 flex flex-wrap gap-2">
                              <span className="font-mono">{c.shortSha}</span>
                              <span>{c.repoName}</span>
                              <span>{formatShortDate(c.authoredAt)}</span>
                            </div>
                          </div>
                        </div>
                        <div className="flex gap-2 shrink-0 font-mono">
                          <span className="text-[var(--stat-add)]">+{c.additions}</span>
                          <span className="text-[var(--stat-del)]">-{c.deletions}</span>
                        </div>
                      </div>

                      {isOpen && (
                        <div className="mt-2 ml-5 space-y-1 border-t border-[var(--border-default)] pt-2">
                          {c.files.map((f, idx) => (
                            <div key={idx} className={`flex justify-between gap-2 text-[11px] ${f.isNoisy ? "opacity-50 line-through" : ""}`}>
                              <span className="font-mono truncate">{f.filePath}</span>
                              <span className="shrink-0 font-mono">
                                {f.isBinary ? (
                                  <span className="text-[var(--text-muted)]">binary</span>
                                ) : (
                                  <>
                                    <span className="text-[var(--stat-add)] mr-1.5">+{f.additions}</span>
                                    <span className="text-[var(--stat-del)]">-{f.deletions}</span>
                                  </>
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!loading && detail && tab === "files" && (
            <div className="space-y-5 text-xs">
              <div>
                <h3 className="font-semibold mb-2">Top Directories</h3>
                <div className="space-y-1.5">
                  {detail.topDirectories.map((d) => (
                    <div key={d.path} className="flex items-center justify-between px-2.5 py-1.5 rounded bg-[var(--bg-surface)] border border-[var(--border-default)]">
                      <span className="font-mono truncate">{d.path}</span>
                      <div className="flex gap-3 shrink-0">
                        <span className="text-[var(--text-muted)]">{d.commits} commits</span>
                        <span className="text-[var(--stat-add)]">+{formatCount(d.additions)}</span>
                        <span className="text-[var(--stat-del)]">-{formatCount(d.deletions)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h3 className="font-semibold mb-2">Top Files</h3>
                <div className="space-y-1">
                  {detail.topFiles.map((f) => (
                    <div key={f.path} className="flex items-center justify-between px-2.5 py-1.5 rounded border border-[var(--border-default)]">
                      <span className="font-mono truncate">{f.path}</span>
                      <div className="flex gap-3 shrink-0">
                        <span className="text-[var(--text-muted)]">{f.commits}x</span>
                        <span className="text-[var(--stat-add)]">+{formatCount(f.additions)}</span>
                        <span className="text-[var(--stat-del)]">-{formatCount(f.deletions)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {!loading && detail && tab === "languages" && (
            <div className="space-y-4 text-xs">
              <LanguageChart langs={detail.languages} isDark={settings.theme === "dark"} />
              <div className="divide-y divide-[var(--border-default)] border border-[var(--border-default)] rounded-md">
                {detail.languages.map((l) => (
                  <div key={l.extension} className="px-3 py-2 flex items-center justify-between">
                    <div>
                      <span className="font-medium">{l.language}</span>{" "}
                      <span className="text-[var(--text-muted)] font-mono">({l.extension})</span>
                    </div>
                    <div className="flex gap-3">
                      <span className="font-semibold">{l.percentage}%</span>
                      <span className="text-[var(--stat-add)]">+{formatCount(l.additions)}</span>
                      <span className="text-[var(--stat-del)]">-{formatCount(l.deletions)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Implement the 5 modals (`AddRemoteModal`, `AliasManagerModal`, `NoiseFilterModal`, `ExportModal`, `SettingsModal`)**

Create `frontend/src/components/modals/AddRemoteModal.tsx`:
```tsx
import { useState } from "react";
import { X } from "lucide-react";
import { api } from "../../api/client";
import { useAppStore } from "../../store/useAppStore";

export function AddRemoteModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const added = await api.addRemoteRepo(url.trim(), name.trim(), token.trim());
      await useAppStore.getState().refreshRepos();
      useAppStore.getState().selectOnlyRepo(added.id);
      onClose();
      setUrl("");
      setName("");
      setToken("");
      void api.syncRepo(added.id);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Add Remote Git Repository</h2>
          <button type="button" onClick={onClose} className="p-1 rounded hover:bg-[var(--bg-elevated)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div>
            <label className="block mb-1 text-[var(--text-muted)]">Repository URL (HTTPS or SSH)</label>
            <input
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://github.com/owner/repo.git or git@github.com:owner/repo.git"
              className="w-full px-3 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)]"
            />
          </div>
          <div>
            <label className="block mb-1 text-[var(--text-muted)]">Display Name (optional)</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Auto-detected from URL"
              className="w-full px-3 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)]"
            />
          </div>
          <div>
            <label className="block mb-1 text-[var(--text-muted)]">Personal Access Token (optional, stored in OS keyring)</label>
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Leave empty to use SSH agent or Git Credential Manager"
              className="w-full px-3 py-2 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)]"
            />
          </div>
          {error && <div className="text-[#f85149]">{error}</div>}
        </div>

        <div className="flex justify-end gap-2 text-xs">
          <button type="button" onClick={onClose} className="px-3 py-1.5 rounded border border-[var(--border-default)]">
            Cancel
          </button>
          <button type="submit" disabled={busy} className="px-3 py-1.5 rounded bg-[#238636] text-white font-medium disabled:opacity-50">
            {busy ? "Adding..." : "Clone & Index"}
          </button>
        </div>
      </form>
    </div>
  );
}
```

Create `frontend/src/components/modals/AliasManagerModal.tsx`:
```tsx
import { useEffect, useState } from "react";
import { X, Trash2, GitMerge } from "lucide-react";
import { api } from "../../api/client";
import type { AliasState } from "../../api/types";
import { useAppStore } from "../../store/useAppStore";

export function AliasManagerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [state, setState] = useState<AliasState | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [canonicalName, setCanonicalName] = useState("");
  const { selectedRepoIds, refreshRepos, refreshDashboard, setToast } = useAppStore();

  const reload = async () => {
    const s = await api.listAliases();
    setState(s);
    await refreshRepos();
    await refreshDashboard();
  };

  useEffect(() => {
    if (open) void api.listAliases().then(setState);
  }, [open]);

  if (!open) return null;

  const mergeEmails = async (name: string, emails: string[]) => {
    if (emails.length < 2) return;
    await api.saveAliasGroup({
      id: 0,
      canonicalName: name || emails[0],
      canonicalEmail: emails[0],
      avatarColor: "",
      memberEmails: emails,
    });
    setSelected([]);
    setCanonicalName("");
    await reload();
  };

  const handleImportMailmap = async () => {
    if (selectedRepoIds.length === 0) return;
    const count = await api.importMailmap(selectedRepoIds[0]);
    setToast(count > 0 ? `Imported ${count} .mailmap groups` : "No .mailmap file found in selected repository");
    await reload();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[85vh] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] flex flex-col"
      >
        <div className="p-4 border-b border-[var(--border-default)] flex items-center justify-between">
          <h2 className="text-sm font-semibold">Author Aliases & .mailmap</h2>
          <div className="flex items-center gap-2">
            {selectedRepoIds.length > 0 && (
              <button onClick={handleImportMailmap} className="text-xs px-2.5 py-1 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)]">
                Import .mailmap
              </button>
            )}
            <button onClick={onClose} className="p-1 rounded hover:bg-[var(--bg-elevated)]">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto space-y-5 text-xs">
          {state && state.suggestions.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-semibold text-[#58a6ff]">Suggested Duplicates</h3>
              {state.suggestions.map((sug, i) => (
                <div key={i} className="p-2.5 rounded border border-[#1f6feb]/40 bg-[#1f6feb]/10 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">{sug.suggestedName} <span className="text-[var(--text-muted)]">({sug.reason})</span></div>
                    <div className="font-mono text-[11px] text-[var(--text-muted)]">{sug.emails.join(" + ")}</div>
                  </div>
                  <button
                    onClick={() => void mergeEmails(sug.suggestedName, sug.emails)}
                    className="px-2.5 py-1 rounded bg-[#1f6feb] text-white flex items-center gap-1 shrink-0"
                  >
                    <GitMerge className="w-3 h-3" /> Merge
                  </button>
                </div>
              ))}
            </div>
          )}

          {state && state.groups.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-semibold">Merged Groups ({state.groups.length})</h3>
              {state.groups.map((g) => (
                <div key={g.id} className="p-2.5 rounded border border-[var(--border-default)] flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">{g.canonicalName}</div>
                    <div className="font-mono text-[11px] text-[var(--text-muted)]">{g.memberEmails.join(", ")}</div>
                  </div>
                  <button
                    onClick={async () => {
                      await api.deleteAliasGroup(g.id);
                      await reload();
                    }}
                    className="p-1.5 rounded text-[#f85149] hover:bg-[var(--bg-elevated)]"
                    title="Unmerge group"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {state && (
            <div className="space-y-2">
              <h3 className="font-semibold">Ungrouped Authors (select 2+ to merge)</h3>
              {selected.length >= 2 && (
                <div className="flex gap-2">
                  <input
                    value={canonicalName}
                    onChange={(e) => setCanonicalName(e.target.value)}
                    placeholder="Canonical display name"
                    className="flex-1 px-2.5 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)]"
                  />
                  <button
                    onClick={() => void mergeEmails(canonicalName, selected)}
                    className="px-3 py-1.5 rounded bg-[#238636] text-white font-medium"
                  >
                    Merge {selected.length}
                  </button>
                </div>
              )}
              <div className="max-h-56 overflow-y-auto divide-y divide-[var(--border-default)] border border-[var(--border-default)] rounded">
                {state.ungrouped.map((u) => {
                  const checked = selected.includes(u.emailNorm);
                  return (
                    <label key={u.emailNorm} className="flex items-center justify-between px-2.5 py-1.5 cursor-pointer hover:bg-[var(--bg-elevated)]/50">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelected((prev) =>
                              prev.includes(u.emailNorm) ? prev.filter((x) => x !== u.emailNorm) : [...prev, u.emailNorm]
                            )
                          }
                          className="accent-[#1f6feb]"
                        />
                        <span className="font-medium">{u.latestName}</span>
                        <span className="font-mono text-[var(--text-muted)]">&lt;{u.emailNorm}&gt;</span>
                      </span>
                      <span className="text-[var(--text-muted)]">{u.commitCount} commits</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
```

Create `frontend/src/components/modals/NoiseFilterModal.tsx`:
```tsx
import { useEffect, useState } from "react";
import { X, Plus, Trash2, RotateCcw } from "lucide-react";
import { api } from "../../api/client";
import type { NoiseRule } from "../../api/types";
import { useAppStore } from "../../store/useAppStore";
import { formatCount } from "../../utils/format";

export function NoiseFilterModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [rules, setRules] = useState<NoiseRule[]>([]);
  const [newPattern, setNewPattern] = useState("");
  const { dashboard, hideNoiseOnlyCommits, setHideNoiseOnlyCommits, refreshDashboard } = useAppStore();

  useEffect(() => {
    if (open) void api.listNoiseRules().then(setRules);
  }, [open]);

  if (!open) return null;

  const saveAndApply = async (next: NoiseRule[]) => {
    setRules(next);
    await api.saveNoiseRules(next);
    await refreshDashboard();
  };

  const addPattern = () => {
    const p = newPattern.trim();
    if (!p) return;
    setNewPattern("");
    void saveAndApply([...rules, { id: 0, pattern: p, category: "custom", enabled: true, isPreset: false }]);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[85vh] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] flex flex-col"
      >
        <div className="p-4 border-b border-[var(--border-default)] flex items-center justify-between">
          <h2 className="text-sm font-semibold">Noise Filter Rules</h2>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                const reset = await api.resetNoiseRulesToDefault();
                setRules(reset);
                await refreshDashboard();
              }}
              className="text-xs px-2 py-1 rounded border border-[var(--border-default)] flex items-center gap-1"
            >
              <RotateCcw className="w-3 h-3" /> Reset presets
            </button>
            <button onClick={onClose} className="p-1 rounded hover:bg-[var(--bg-elevated)]">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4 overflow-y-auto text-xs">
          {dashboard && (
            <div className="p-2.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)] text-[var(--text-muted)]">
              Current window impact: <b>{formatCount(dashboard.noiseImpact.excludedFiles)}</b> file changes excluded (
              <span className="text-[var(--stat-add)]">+{formatCount(dashboard.noiseImpact.excludedAdditions)}</span> /{" "}
              <span className="text-[var(--stat-del)]">-{formatCount(dashboard.noiseImpact.excludedDeletions)}</span>)
            </div>
          )}

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={hideNoiseOnlyCommits}
              onChange={(e) => setHideNoiseOnlyCommits(e.target.checked)}
              className="accent-[#1f6feb]"
            />
            <span>Hide commits that touch only noise-filtered files</span>
          </label>

          <div className="flex gap-2">
            <input
              value={newPattern}
              onChange={(e) => setNewPattern(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addPattern()}
              placeholder="Add glob pattern (e.g. docs/generated/** or *.snap)"
              className="flex-1 px-2.5 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)] font-mono"
            />
            <button onClick={addPattern} className="px-3 py-1.5 rounded bg-[#238636] text-white flex items-center gap-1">
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>

          <div className="divide-y divide-[var(--border-default)] border border-[var(--border-default)] rounded">
            {rules.map((r, idx) => (
              <div key={`${r.pattern}-${idx}`} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 cursor-pointer min-w-0">
                  <input
                    type="checkbox"
                    checked={r.enabled}
                    onChange={() => {
                      const next = rules.map((item, i) => (i === idx ? { ...item, enabled: !item.enabled } : item));
                      void saveAndApply(next);
                    }}
                    className="accent-[#1f6feb]"
                  />
                  <span className="font-mono truncate">{r.pattern}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-elevated)] text-[var(--text-muted)]">{r.category}</span>
                </label>
                {!r.isPreset && (
                  <button
                    onClick={() => void saveAndApply(rules.filter((_, i) => i !== idx))}
                    className="text-[#f85149] p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
```

Create `frontend/src/components/modals/ExportModal.tsx`:
```tsx
import { X, FileSpreadsheet, FileJson, Image } from "lucide-react";
import { toPng } from "html-to-image";
import type * as echarts from "echarts";
import { api } from "../../api/client";
import { useAppStore } from "../../store/useAppStore";

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  getDashboardEl: () => HTMLElement | null;
  getOverviewChart: () => echarts.ECharts | null;
}

export function ExportModal({ open, onClose, getDashboardEl, getOverviewChart }: ExportModalProps) {
  const { buildQuery, settings, setToast } = useAppStore();
  if (!open) return null;

  const runExport = async (fn: () => Promise<string>) => {
    try {
      const path = await fn();
      if (path) setToast(`Saved to ${path}`);
      onClose();
    } catch (err) {
      setToast(String(err));
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Export Report</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-[var(--bg-elevated)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <button
            onClick={() => void runExport(() => api.exportCSV(buildQuery(), "summary"))}
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#3fb950]" />
            <div>
              <div className="font-medium">CSV — Contributors Summary</div>
              <div className="text-[var(--text-muted)]">Rank, author, email, commits, additions, deletions</div>
            </div>
          </button>

          <button
            onClick={() => void runExport(() => api.exportCSV(buildQuery(), "commits"))}
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#58a6ff]" />
            <div>
              <div className="font-medium">CSV — Detailed Commit Log</div>
              <div className="text-[var(--text-muted)]">Every commit in the active range with filtered diff stats</div>
            </div>
          </button>

          <button
            onClick={() => void runExport(() => api.exportJSON(buildQuery()))}
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left"
          >
            <FileJson className="w-4 h-4 text-[#d29922]" />
            <div>
              <div className="font-medium">JSON — Full Analytics Report</div>
              <div className="text-[var(--text-muted)]">Query filters, timelines, and contributor metrics</div>
            </div>
          </button>

          <button
            onClick={() =>
              void runExport(async () => {
                const overviewChart = getOverviewChart();
                if (overviewChart) {
                  const dataUrl = overviewChart.getDataURL({
                    type: "png",
                    pixelRatio: 2,
                    backgroundColor: settings.theme === "dark" ? "#0d1117" : "#ffffff",
                  });
                  return api.savePNGFile("commits-over-time.png", dataUrl);
                }
                return "";
              })
            }
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left"
          >
            <Image className="w-4 h-4 text-[#8957e5]" />
            <div>
              <div className="font-medium">PNG — Overview Chart</div>
              <div className="text-[var(--text-muted)]">2x crisp snapshot of Commits over time</div>
            </div>
          </button>

          <button
            onClick={() =>
              void runExport(async () => {
                const dashboardEl = getDashboardEl();
                if (!dashboardEl) return "";
                const dataUrl = await toPng(dashboardEl, {
                  pixelRatio: 2,
                  backgroundColor: settings.theme === "dark" ? "#0d1117" : "#ffffff",
                });
                return api.savePNGFile("contributors-dashboard.png", dataUrl);
              })
            }
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left"
          >
            <Image className="w-4 h-4 text-[#db61a2]" />
            <div>
              <div className="font-medium">PNG — Full Contributors Dashboard</div>
              <div className="text-[var(--text-muted)]">Overview chart + visible contributor cards</div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}
```

Create `frontend/src/components/modals/SettingsModal.tsx`:
```tsx
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { api } from "../../api/client";
import { useAppStore } from "../../store/useAppStore";

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings, applyTheme, setToast } = useAppStore();
  const [theme, setTheme] = useState(settings.theme);
  const [avatarsOnline, setAvatarsOnline] = useState(settings.avatarsOnlineEnabled);
  const [gitBin, setGitBin] = useState(settings.gitBinaryPath);

  useEffect(() => {
    if (open) {
      setTheme(settings.theme);
      setAvatarsOnline(settings.avatarsOnlineEnabled);
      setGitBin(settings.gitBinaryPath);
    }
  }, [open, settings]);

  if (!open) return null;

  const handleSave = async () => {
    const next = { theme, avatarsOnlineEnabled: avatarsOnline, gitBinaryPath: gitBin.trim() };
    await api.saveSettings(next);
    useAppStore.setState({ settings: next });
    applyTheme(theme);
    const gitStatus = await api.checkGitAvailable();
    useAppStore.setState({ gitStatus });
    setToast("Settings saved");
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Settings</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-[var(--bg-elevated)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block mb-1 text-[var(--text-muted)]">Theme</label>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as "dark" | "light")}
              className="w-full px-3 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)]"
            >
              <option value="dark">GitHub Dark</option>
              <option value="light">GitHub Light</option>
            </select>
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={avatarsOnline}
              onChange={(e) => setAvatarsOnline(e.target.checked)}
              className="accent-[#1f6feb]"
            />
            <span>Enable online Gravatar / GitHub avatar lookup (off = 100% offline)</span>
          </label>

          <div>
            <label className="block mb-1 text-[var(--text-muted)]">Custom git binary path (leave empty for PATH)</label>
            <input
              value={gitBin}
              onChange={(e) => setGitBin(e.target.value)}
              placeholder="git"
              className="w-full px-3 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)] font-mono"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-3 py-1.5 rounded border border-[var(--border-default)]">
            Cancel
          </button>
          <button onClick={handleSave} className="px-3 py-1.5 rounded bg-[#238636] text-white font-medium">
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Wire full `frontend/src/App.tsx` and update `frontend/src/App.test.tsx`**

Replace `frontend/src/App.tsx`:
```tsx
import { useEffect, useRef, useState } from "react";
import type * as echarts from "echarts";
import { AlertTriangle, FolderGit2 } from "lucide-react";
import { api } from "./api/client";
import { useAppStore } from "./store/useAppStore";
import { Sidebar } from "./components/sidebar/Sidebar";
import { FilterHeader } from "./components/dashboard/FilterHeader";
import { OverviewCard } from "./components/dashboard/OverviewCard";
import { ContributorGrid } from "./components/dashboard/ContributorGrid";
import { ContributorDrawer } from "./components/drilldown/ContributorDrawer";
import { AddRemoteModal } from "./components/modals/AddRemoteModal";
import { AliasManagerModal } from "./components/modals/AliasManagerModal";
import { NoiseFilterModal } from "./components/modals/NoiseFilterModal";
import { ExportModal } from "./components/modals/ExportModal";
import { SettingsModal } from "./components/modals/SettingsModal";

export function App() {
  const { gitStatus, repos, selectedRepoIds, toast, setToast, loadInitial, handleSyncProgress } = useAppStore();
  const [addRemoteOpen, setAddRemoteOpen] = useState(false);
  const [aliasesOpen, setAliasesOpen] = useState(false);
  const [noiseOpen, setNoiseOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const dashboardRef = useRef<HTMLDivElement>(null);
  const overviewChartRef = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    void loadInitial();
    const unsub = api.onSyncProgress(handleSyncProgress);
    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(t);
  }, [toast]);

  return (
    <div className="h-screen flex overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Sidebar
        onOpenAddRemote={() => setAddRemoteOpen(true)}
        onOpenAliases={() => setAliasesOpen(true)}
        onOpenNoise={() => setNoiseOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="flex-1 overflow-y-auto p-6 space-y-5">
        {gitStatus && !gitStatus.available && (
          <div className="rounded-lg border border-[#f85149]/60 bg-[#f85149]/10 p-4 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#f85149]" />
              <span>Git executable not found in PATH. Install Git or set a custom path in Settings.</span>
            </div>
            <button onClick={() => setSettingsOpen(true)} className="px-2.5 py-1 rounded border border-[#f85149]/60">
              Open Settings
            </button>
          </div>
        )}

        {repos.length === 0 || selectedRepoIds.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-3">
            <FolderGit2 className="w-12 h-12 text-[var(--text-muted)]" />
            <h1 className="text-lg font-semibold">GitCheckCommits</h1>
            <p className="text-xs text-[var(--text-muted)]">
              Add a local Git folder or paste a remote Git URL (GitHub, GitLab, Bitbucket, Gitea, self-hosted) in the
              sidebar to explore contributor statistics, timelines, and file-level activity.
            </p>
          </div>
        ) : (
          <div ref={dashboardRef} className="space-y-5">
            <FilterHeader onOpenExport={() => setExportOpen(true)} onOpenNoise={() => setNoiseOpen(true)} />
            <OverviewCard onChartInstance={(inst) => (overviewChartRef.current = inst)} />
            <ContributorGrid onOpenAliases={() => setAliasesOpen(true)} />
          </div>
        )}
      </main>

      <ContributorDrawer />
      <AddRemoteModal open={addRemoteOpen} onClose={() => setAddRemoteOpen(false)} />
      <AliasManagerModal open={aliasesOpen} onClose={() => setAliasesOpen(false)} />
      <NoiseFilterModal open={noiseOpen} onClose={() => setNoiseOpen(false)} />
      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        getDashboardEl={() => dashboardRef.current}
        getOverviewChart={() => overviewChartRef.current}
      />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 px-3.5 py-2 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-default)] text-xs shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
```

Update `frontend/src/App.test.tsx`:
```tsx
import { render, screen } from "@testing-library/react";
import { vi } from "vitest";

vi.mock("./api/client", () => ({
  api: {
    checkGitAvailable: vi.fn().mockResolvedValue({ available: true, version: "git 2.50", binaryPath: "git" }),
    getSettings: vi.fn().mockResolvedValue({ theme: "dark", avatarsOnlineEnabled: false, gitBinaryPath: "" }),
    listRepos: vi.fn().mockResolvedValue([]),
    listWorkspaces: vi.fn().mockResolvedValue([]),
    listAliases: vi.fn().mockResolvedValue({ groups: [], ungrouped: [], suggestions: [] }),
    listNoiseRules: vi.fn().mockResolvedValue([]),
    onSyncProgress: vi.fn().mockReturnValue(() => {}),
  },
}));

import { App } from "./App";

describe("App empty state", () => {
  it("renders onboarding prompt when no repositories are added", async () => {
    render(<App />);
    expect(await screen.findByText(/Add a local Git folder/i)).toBeTruthy();
  });
});
```

- [ ] **Step 4: Run Vitest and production Vite build**

Run: `Set-Location E:\Projects\GitCheckCommits\frontend; npm test; npm run build`
Expected: All Vitest tests pass and `vite build` succeeds cleanly.

- [ ] **Step 5: Commit**

Run:
```powershell
git add frontend/src/components/drilldown frontend/src/components/modals frontend/src/App.tsx frontend/src/App.test.tsx
git commit -m "feat: add contributor drill-down drawer, alias/noise/export/settings modals, and root app wiring"
```

---

### Task 12: Desktop Build Verification, Cross-Platform CI & Polished README

**Files:**
- Create: `.github/workflows/release.yml`
- Modify: `README.md`

**Interfaces:**
- Consumes: Complete Go backend + React frontend.
- Produces: Verified native Windows `.exe` via `wails build`, cross-platform release CI workflow, and a polished `README.md` inspired by `github.com/krl76/VeyonMacOS`.

- [ ] **Step 1: Run full backend and frontend test suites + native Wails production build**

Run:
```powershell
Set-Location E:\Projects\GitCheckCommits; go test -race -v ./...
Set-Location E:\Projects\GitCheckCommits\frontend; npm test; npm run build
Set-Location E:\Projects\GitCheckCommits; wails build
Get-Item E:\Projects\GitCheckCommits\build\bin\GitCheckCommits.exe
```
Expected: All Go tests pass with `-race`, all Vitest tests pass, and `build\bin\GitCheckCommits.exe` is produced (~10–15 MB).

- [ ] **Step 2: Add cross-platform GitHub Actions workflow `.github/workflows/release.yml`**

Create `.github/workflows/release.yml`:
```yaml
name: Build Desktop Binaries

on:
  push:
    tags:
      - "v*"
  workflow_dispatch:

jobs:
  build:
    strategy:
      fail-fast: false
      matrix:
        include:
          - os: windows-latest
            platform: windows/amd64
            artifact: build/bin/GitCheckCommits.exe
          - os: macos-latest
            platform: darwin/universal
            artifact: build/bin/GitCheckCommits.app
          - os: ubuntu-latest
            platform: linux/amd64
            artifact: build/bin/GitCheckCommits

    runs-on: ${{ matrix.os }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-go@v5
        with:
          go-version: "1.24"
      - uses: actions/setup-node@v4
        with:
          node-version: "22"

      - name: Install Linux WebKit dependencies
        if: runner.os == 'Linux'
        run: |
          sudo apt-get update
          sudo apt-get install -y libgtk-3-dev libwebkit2gtk-4.0-dev

      - name: Run Go tests
        run: go test ./...

      - name: Run Frontend tests
        working-directory: frontend
        run: |
          npm ci
          npm test

      - name: Install Wails CLI
        run: go install github.com/wailsapp/wails/v2/cmd/wails@latest

      - name: Build Wails binary
        run: wails build -platform ${{ matrix.platform }}

      - name: Upload artifact
        uses: actions/upload-artifact@v4
        with:
          name: GitCheckCommits-${{ matrix.os }}
          path: ${{ matrix.artifact }}
```

- [ ] **Step 3: Inspect `github.com/krl76/VeyonMacOS` README style and write polished `README.md`**

Inspect `https://raw.githubusercontent.com/krl76/VeyonMacOS/main/README.md` (if publicly reachable) to match section cadence, badges, visual hierarchy, and Russian/English presentation style, then update `README.md` with:
- Project title, tagline, and badges (Go, Wails, React, TypeScript, License, Platforms)
- Key features list mirroring all shipped capabilities
- Quick Start / Build from source instructions (Windows / macOS / Linux)
- Usage guide (Local repos, Remote URLs + SSH/GCM/PAT, Multi-repo Workspaces, Aliases & `.mailmap`, Noise Filter, Export)
- Architecture overview (`internal/*` + `frontend/src/*`)
- Privacy & Security guarantees (read-only local repos, OS keyring, offline-first SQLite cache)

- [ ] **Step 4: Commit CI workflow and README**

Run:
```powershell
git add .github/workflows/release.yml README.md
git commit -m "docs: add polished README and cross-platform Wails release workflow"
```

---

## Plan Self-Review Checklist (Completed)

- **Spec coverage:** Every requirement in `docs/superpowers/specs/2026-12-03-gitcheckcommits-design.md` maps cleanly to a task:
  - Local + Remote bare-cache repos & OS keyring auth → Tasks 2, 5, 11
  - Streaming `git log --numstat -M` with renames/binary/merges → Task 3
  - Pure-Go SQLite cache, incremental sync, force-push rebuild, workspaces → Tasks 4, 5
  - `.mailmap` import, manual alias groups, auto-duplicate suggestions → Tasks 6, 8, 11
  - Dynamic glob noise filtering + presets + `HideNoiseOnlyCommits` → Tasks 6, 7, 11
  - GitHub Contributors UI (Overview chart + `dataZoom` brush, Period/Metric/Branch/Merge filters, SharedMaxY mini-charts, ranked cards) → Tasks 7, 9, 10
  - Contributor drill-down (Commits, Files & Dirs, Languages) → Tasks 7, 11
  - Multi-repo aggregation + repo breakdown → Tasks 7, 10, 11
  - CSV / JSON / PNG export → Tasks 8, 10, 11
  - Packaging, cross-platform CI & `VeyonMacOS`-style README → Task 12
- **Placeholder scan:** Zero `TBD`/`TODO` placeholders; every Go/TS task includes complete concrete code and real tests.
- **Type consistency:** All Go DTO JSON tags (`repoIds`, `branchMode`, `excludeMerges`, `windowBuckets`, `sharedMaxY`, `repoBreakdown`, `noiseImpact`, etc.) match `frontend/src/api/types.ts` 1:1.

<div align="center">

# GitCheckCommits

**Fast, offline-first Git contributor analytics for local and remote repositories.**

*Explore commit velocity, code churn, noise-filtered diffs, and multi-repo workspaces in a native ~16.2 MB desktop application.*

[![Build Desktop Binaries](https://github.com/krl76/GitCheckCommits/actions/workflows/release.yml/badge.svg)](https://github.com/krl76/GitCheckCommits/actions/workflows/release.yml)
![Go 1.26.5](https://img.shields.io/badge/Go-1.26.5-00ADD8?logo=go&logoColor=white)
![Wails v2](https://img.shields.io/badge/Wails-v2.17-DF0000?logo=go&logoColor=white)
![React + ECharts](https://img.shields.io/badge/React_19-ECharts_5-61DAFB?logo=react&logoColor=black)
![Platforms](https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-555555)

[Overview](#overview) •
[Key Features](#key-features) •
[Tech Stack & Performance](#tech-stack--performance) •
[Quick Start](#quick-start) •
[Usage Guide](#usage-guide) •
[Architecture](#architecture) •
[Security & Privacy](#security--privacy) •
[Testing](#testing) •
**[Русская версия](README.ru.md)**

</div>

---

## Overview

**GitCheckCommits** is a cross-platform desktop analytics tool modeled after GitHub's *Contributors* insights view — built to run completely locally over one or many Git repositories without uploading your source code or commit history to third-party servers.

Point it at local repository folders, clone remote HTTPS/SSH repositories into a managed bare cache, combine multiple repositories into named workspaces, merge duplicate author identities, strip lockfile and generated-code noise, and inspect interactive timelines and contributor drill-downs backed by a local SQLite cache.

---

## Key Features

- **GitHub-Style Contributors Dashboard**
  - Interactive **Commits over time** overview chart with ECharts brush selection synchronized across all contributor cards.
  - Ranked **Top Contributor Cards** with shared X and Y axes (`sharedMaxY`) so relative activity across contributors is immediately comparable.
  - Metric switcher across **Commits**, **Additions (`++`)**, and **Deletions (`--`)**.
  - Automatic time bucketing (**week** by default, **day** when the selected window is under 60 days, or **month**), plus period presets (`All`, `Last 30 days`, `Last 3 months`, `Last year`, `Custom`).
  - Branch selector (**Default branch**, **All branches**, or any **Specific branch**) and **Exclude merge commits** toggle (`enabled` by default).
  - **GitHub Dark** default palette (`#0d1117` canvas, `#161b22` surface, `#1f6feb` accent, `#3fb950` additions, `#f85149` deletions) with optional **GitHub Light** theme.

- **Local, Remote & Multi-Repo Workspaces**
  - **Local folders** indexed strictly read-only via `git log` — your working tree and `.git` state are never modified.
  - **Remote URLs** (HTTPS & SSH) cached as managed `--bare` clones with incremental `fetch`, live sync progress stages (`cloning`, `fetching`, `indexing`, `done`), and per-repo cancellation.
  - **Multi-Repo Workspaces** to save and switch between combined repository sets with per-repository breakdowns for each contributor.

- **Author Alias Resolution & `.mailmap`**
  - Automatic duplicate-author detection across emails and display names.
  - Manual alias grouping to merge multiple emails under a canonical author identity.
  - One-click **`.mailmap` import** directly from tracked repositories.

- **Configurable Noise Filter**
  - Enabled by default with **19 built-in glob presets** across three categories:
    - **Lockfiles:** `package-lock.json`, `yarn.lock`, `pnpm-lock.yaml`, `go.sum`, `Cargo.lock`, `poetry.lock`, `composer.lock`, `Gemfile.lock`
    - **Build / Vendor:** `vendor/**`, `**/node_modules/**`, `dist/**`, `build/**`, `.next/**`, `out/**`
    - **Generated:** `**/*.min.js`, `**/*.min.css`, `**/*.map`, `**/*.pb.go`, `**/*.generated.*`
  - Custom glob patterns via `doublestar`, impact summary (`excludedFiles`, `excludedAdditions`, `excludedDeletions`), and an option to hide noise-only commits.

- **Contributor Drill-Down & Exports**
  - Slide-over drawer with **Commits** (debounced search + expandable per-file diffs), **Top Directories & Files**, and **Languages** breakdown chart.
  - Export **CSV** (contributors summary or detailed commit log), **JSON** (full analytics report with active filters), and **2x PNG** snapshots (overview chart or full contributors dashboard).

---

## Tech Stack & Performance

| Layer | Technology | Notes |
| --- | --- | --- |
| **Desktop Shell** | Wails v2 (`v2.17.1`) | Uses native OS WebView (WebView2 on Windows, WebKit on macOS/Linux) — zero bundled Chromium |
| **Backend** | Go (`1.26.5`) | Streaming `git log` parser, incremental sync, analytics & export engines |
| **Storage** | SQLite (`modernc.org/sqlite`) | Pure-Go SQLite driver — zero CGO dependency, indexed commit & file-diff cache |
| **Credentials** | `go-keyring` | OS native keychain / Credential Manager / Secret Service for optional PATs |
| **Frontend** | React 19, TypeScript, Zustand, Tailwind CSS v4 | Fast reactive state with stale-response guards and responsive layout |
| **Charts** | Apache ECharts 5 (`echarts`) | Synchronized brush timelines, mini-charts, and language breakdown |

- **Native binary footprint:** Verified Windows production build (`build/bin/GitCheckCommits.exe`) is **`16.2 MB`** (`16,986,112` bytes) — compared to typical 100–200+ MB Electron bundles.
- **Incremental sync:** Subsequent syncs compare branch tip SHAs (`branch_tips`) and only index new commits, automatically recovering cleanly if history was force-pushed.

---

## Quick Start

### Prerequisites

- **Go** `1.26.5+` (see [`go.mod`](go.mod))
- **Node.js** `22+` and `npm`
- **Git** installed on `PATH` (or configured via **Settings → Custom git binary path**)
- **Wails CLI v2:**
  ```bash
  go install github.com/wailsapp/wails/v2/cmd/wails@latest
  ```
  *(or `@v2.17.1` to pin to the exact version in `go.mod`)*

Platform-specific WebView dependencies:
- **Windows:** Microsoft Edge WebView2 Runtime (preinstalled on Windows 10/11).
- **macOS:** Xcode Command Line Tools (`xcode-select --install`).
- **Linux (Ubuntu / Debian):**
  ```bash
  sudo apt-get update
  sudo apt-get install -y libgtk-3-dev libwebkit2gtk-4.1-dev
  ```
  *(Use `libwebkit2gtk-4.0-dev` on older distributions prior to Ubuntu 24.04.)*

### Build & Run from Source

```bash
# 1. Clone the repository
git clone https://github.com/krl76/GitCheckCommits.git
cd GitCheckCommits

# 2. Install frontend dependencies
cd frontend && npm ci && cd ..

# 3. Run in development mode (hot reload)
wails dev

# 4. Build production desktop binary
# Windows / macOS:
wails build

# Linux (with WebKit2GTK 4.1):
wails build -tags webkit2_41
```

The compiled output is placed in `build/bin/`:
- Windows: `build/bin/GitCheckCommits.exe`
- macOS: `build/bin/GitCheckCommits.app`
- Linux: `build/bin/GitCheckCommits`

Prebuilt CI artifacts for Windows (`windows/amd64`), macOS (`darwin/universal`), and Linux (`linux/amd64`) are also produced by [`.github/workflows/release.yml`](.github/workflows/release.yml) on version tags (`v*`) or manual dispatch.

---

## Usage Guide

1. **Add Repositories**
   - **Local Folder:** Click **Add Local** in the sidebar to pick any existing Git repository directory. GitCheckCommits only runs read-only `git` commands against it.
   - **Remote URL:** Click **Add Remote** and enter an HTTPS or SSH URL. Authentication works via your existing SSH agent / Git Credential Manager, or an optional Personal Access Token (PAT).
2. **Create Multi-Repo Workspaces**
   - Select multiple repositories in the sidebar and save them as a named **Workspace** to analyze cross-repo team contributions together.
3. **Consolidate Author Aliases**
   - Open **Aliases** to review automatic duplicate suggestions, group multiple email addresses under one canonical name, or import rules from a repository's `.mailmap`.
4. **Filter Noise & Explore Contributors**
   - Toggle **Noise filter** in the header or click the filter icon to customize glob patterns and optionally hide commits that only touch noisy files.
   - Drag across the **Commits over time** chart to brush-select a custom date range; click any contributor card to open the drill-down drawer (**Commits**, **Top Files/Dirs**, **Languages**).
5. **Export Reports**
   - Click **Export** to save a **Contributors Summary CSV**, **Detailed Commit Log CSV**, **Full Analytics JSON**, or **2x PNG** images of the overview chart or full dashboard.

---

## Architecture

```text
GitCheckCommits/
├── main.go                       # Wails v2 entry point & embedded frontend/dist assets
├── app.go                        # Go <-> Frontend bound API methods, dialogs & event emission
├── wails.json                    # Wails project configuration
├── internal/
│   ├── analytics/                # Aggregation engine: time bucketing, sharedMaxY, drill-down stats
│   ├── exporter/                 # CSV (summary & commit log) and JSON report writers
│   ├── filter/                   # Doublestar glob matcher for noise exclusion rules
│   ├── gitexec/                  # Safe exec.CommandContext runner, env-only auth & secret redaction
│   ├── gitlog/                   # Streaming git log parser (commit metadata, numstat, renames)
│   ├── identity/                 # Email normalization, .mailmap parser & duplicate suggestions
│   ├── keyring/                  # OS keyring wrapper (zalando/go-keyring) + test memory store
│   ├── repo/                     # Local/remote repo manager, bare cache, incremental sync & cancel
│   └── store/                    # Pure-Go SQLite persistence, schema & default noise presets
├── frontend/src/
│   ├── api/                      # Typed Wails runtime wrappers & TypeScript models
│   ├── store/                    # Zustand application state, stale-response & filter management
│   ├── utils/                    # ECharts option builders & formatting helpers
│   └── components/
│       ├── sidebar/              # Repositories & multi-repo workspaces navigation
│       ├── dashboard/            # Filter header, overview card & synchronized contributor grid
│       ├── charts/               # ECharts wrappers (overview, mini-charts, language breakdown)
│       ├── drilldown/            # Contributor detail drawer (commits, files, languages)
│       └── modals/               # Add remote, aliases, noise rules, export & settings dialogs
└── .github/workflows/release.yml # Cross-platform CI test & Wails build workflow
```

App state and caches are stored under the OS user config directory (`os.UserConfigDir()/GitCheckCommits/`):
- `cache.db` — SQLite metadata, commit history, branch mappings, workspaces, aliases, and settings.
- `repos/` — Managed `--bare` clones for remote repositories (deleted cleanly when removed from the app).

---

## Security & Privacy

- **Strictly read-only local access:** Local repositories are queried via `git log` and `git show-ref` — GitCheckCommits never stages, commits, fetches into, or alters your local working directories.
- **Command-injection safe:** All `git` invocations use `exec.CommandContext(ctx, gitBin, args...)` directly (never shell interpolation), enforce `GIT_TERMINAL_PROMPT=0` and `GCM_INTERACTIVE=never`, and separate revision/path arguments with `--`.
- **Zero-disk PAT handling:** Optional Personal Access Tokens are stored exclusively in the OS keyring (`GitCheckCommits` / `repo:<id>`), never written to SQLite, `.git/config`, or remote URLs. Tokens are passed to `git` only via Git 2.31+ `GIT_CONFIG_*` environment variables (`http.extraheader`), URL userinfo is stripped via `SanitizeURL`, and secrets are redacted from error output.
- **100% offline by default:** Online Gravatar/GitHub avatar lookups are disabled (`avatarsOnlineEnabled: false`) by default and remain strictly opt-in in **Settings**.

---

## Testing

Run the full backend and frontend test suites locally:

```bash
# Go backend tests & static checks (Linux / macOS with race detector)
go test -race ./...
go vet ./...

# Go backend tests & static checks (Windows without CGO/gcc)
go test -count=1 ./...
go vet ./...

# Frontend unit & component tests (Vitest) + TypeScript / Vite build check
cd frontend
npm test
npm run build
```

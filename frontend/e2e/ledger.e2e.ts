import { expect, test } from "@playwright/test";

/*
  Ledger mode (P1-2) is behind a flag, so it gets its own spec: the default
  card grid is covered by smoke.e2e.ts.
*/

const NOW = Math.floor(Date.now() / 1000);
const WEEK = 7 * 86400;

const buckets = Array.from({ length: 8 }, (_, i) => {
  const ts = NOW - (7 - i) * WEEK;
  const commits = 4 + i;
  return { timestamp: ts, commits, additions: commits * 100, deletions: commits * 30 };
});

const contributors = [
  { name: "Alice Johnson", commits: 120 },
  { name: "Bob Smith", commits: 80 },
  { name: "Chen Wei", commits: 40 },
].map((entry, idx) => ({
  key: `author-${idx + 1}`,
  groupId: idx + 1,
  rank: idx + 1,
  displayName: entry.name,
  primaryEmail: `${entry.name.toLowerCase().replace(/\s+/g, ".")}@example.com`,
  avatarColor: "#12626e",
  commits: entry.commits,
  additions: entry.commits * 100,
  deletions: entry.commits * 30,
  series: buckets.map((_, i) => 2 + ((i + idx) % 5)),
  repoBreakdown: [],
}));

const dashboard = {
  resolvedGranularity: "week",
  minTimestamp: buckets[0].timestamp,
  maxTimestamp: buckets[buckets.length - 1].timestamp,
  windowStart: buckets[0].timestamp,
  windowEnd: buckets[buckets.length - 1].timestamp + WEEK,
  totalCommits: 240,
  totalAdditions: 24000,
  totalDeletions: 7200,
  fullTimeline: buckets,
  windowBuckets: buckets,
  sharedMaxY: 6,
  contributors,
  noiseImpact: { excludedFiles: 0, excludedAdditions: 0, excludedDeletions: 0, activeRulesCount: 0 },
};

const repos = [
  {
    id: 1,
    name: "gitcheckcommits",
    sourceType: "local",
    sourceLocation: "/src/app",
    cachePath: "/cache/1",
    defaultBranch: "main",
    hasToken: false,
    lastSyncedAt: NOW,
    lastError: "",
    createdAt: NOW - 999999,
    ownerName: "krl76",
  },
];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("gcc.ledgerGrid", "1");
    } catch {
      /* ignore */
    }
  });
  await page.route("**/wails/runtime", async (route) => {
    let body: { object?: number; method?: number; args?: { methodID?: number; args?: unknown[] } | null } = {};
    try {
      body = route.request().postDataJSON();
    } catch {
      body = {};
    }
    if (body.object === 8) {
      await route.fulfill({ status: 200, contentType: "application/json", body: "null" });
      return;
    }
    let result: unknown = null;
    switch (body.args?.methodID) {
      case 1489604760: // CheckGitAvailable
        result = { available: true, version: "git version 2.45.0", binaryPath: "git" };
        break;
      case 2554697378: // GetSettings
        result = {
          theme: "dark",
          avatarsOnlineEnabled: false,
          gitBinaryPath: "",
          autoCheckUpdates: false,
          language: "en",
          customTheme: "",
          autoSyncIntervalMin: 0,
          detectRenames: true,
          timezoneMode: "utc",
        };
        break;
      case 1802013974: // ListRepos
        result = repos;
        break;
      case 2132097265: // ListRepoGroups
      case 1856021707: // ListWorkspaces
      case 4081225392: // ListGitHubProfiles
      case 1219242339: // ListUnifiedProfiles
      case 928568976: // ListNoiseRules
        result = [];
        break;
      case 410197931: // ListAliases
        result = { groups: [], ungrouped: [], suggestions: [] };
        break;
      case 1480556887: // GetUISession
        result = { viewMode: "dashboard", selectedRepoIds: [1], selectedProfileIds: [], activeUnifiedProfileId: 0 };
        break;
      case 1780012486: // GetAppVersion
        result = "1.0.0";
        break;
      case 2347956003: // CheckForUpdate
        result = { available: false };
        break;
      case 164996217: // GetDashboard
        result = dashboard;
        break;
      case 3649264093: // ListBranches
        result = ["main"];
        break;
      case 3959304637: // GetContributorDetail
        result = {
          summary: contributors[1],
          commits: [],
          topDirectories: [],
          topFiles: [],
          languages: [],
        };
        break;
      default:
        result = null;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(result) });
  });
});

test("renders the ledger table when the flag is on and opens a contributor from a row", async ({ page }) => {
  await page.goto("/");

  const table = page.getByRole("table");
  await expect(table).toBeVisible();
  await expect(table.getByRole("row")).toHaveCount(4); // header + 3 contributors
  await expect(table.getByText("Alice Johnson")).toBeVisible();
  await expect(table.getByText("50%")).toBeVisible(); // 120 / 240

  await page.getByRole("button", { name: "Open details for Bob Smith" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Bob Smith" })).toBeVisible();
});

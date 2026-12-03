import { vi } from "vitest";

vi.mock("../api/client", () => ({
  api: {
    checkGitAvailable: vi.fn().mockResolvedValue({ available: true, version: "2.45.0", binaryPath: "git" }),
    getSettings: vi.fn().mockResolvedValue({ theme: "dark", avatarsOnlineEnabled: false, gitBinaryPath: "" }),
    listRepos: vi.fn().mockResolvedValue([]),
    listWorkspaces: vi.fn().mockResolvedValue([]),
    listAliases: vi.fn().mockResolvedValue({ groups: [], ungrouped: [], suggestions: [] }),
    listNoiseRules: vi.fn().mockResolvedValue([]),
    listBranches: vi.fn().mockResolvedValue(["main"]),
    getDashboard: vi.fn().mockResolvedValue(null),
  },
}));

import { api } from "../api/client";
import type { DashboardResponse } from "../api/types";
import { useAppStore } from "./useAppStore";

function makeDashboard(totalCommits: number): DashboardResponse {
  return {
    resolvedGranularity: "week",
    minTimestamp: 1700000000,
    maxTimestamp: 1700604800,
    windowStart: 1700000000,
    windowEnd: 1700604800,
    totalCommits,
    totalAdditions: totalCommits * 10,
    totalDeletions: totalCommits * 2,
    fullTimeline: [],
    windowBuckets: [],
    sharedMaxY: totalCommits,
    contributors: [],
    noiseImpact: { excludedFiles: 0, excludedAdditions: 0, excludedDeletions: 0, activeRulesCount: 0 },
  };
}

function deferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useAppStore", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAppStore.setState({
      repos: [],
      selectedRepoIds: [],
      branches: [],
      dashboard: null,
      loadingDashboard: false,
      toast: null,
    });
  });

  it("toggles repository selection without duplicating IDs", () => {
    useAppStore.setState({ selectedRepoIds: [1] });
    useAppStore.getState().toggleRepoSelection(2);
    expect(useAppStore.getState().selectedRepoIds).toEqual([1, 2]);
    useAppStore.getState().toggleRepoSelection(1);
    expect(useAppStore.getState().selectedRepoIds).toEqual([2]);
  });

  it("ignores stale getDashboard responses that resolve out of order", async () => {
    const first = deferred<DashboardResponse>();
    const second = deferred<DashboardResponse>();
    vi.mocked(api.getDashboard)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    useAppStore.setState({ selectedRepoIds: [1] });

    const p1 = useAppStore.getState().refreshDashboard();
    const p2 = useAppStore.getState().refreshDashboard();

    second.resolve(makeDashboard(200));
    await p2;

    expect(useAppStore.getState().dashboard?.totalCommits).toBe(200);
    expect(useAppStore.getState().loadingDashboard).toBe(false);

    first.resolve(makeDashboard(100));
    await p1;

    expect(useAppStore.getState().dashboard?.totalCommits).toBe(200);
    expect(useAppStore.getState().loadingDashboard).toBe(false);
  });

  it("ignores stale getDashboard rejections without overwriting newer state or toast", async () => {
    const first = deferred<DashboardResponse>();
    const second = deferred<DashboardResponse>();
    vi.mocked(api.getDashboard)
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);

    useAppStore.setState({ selectedRepoIds: [1] });

    const p1 = useAppStore.getState().refreshDashboard();
    const p2 = useAppStore.getState().refreshDashboard();

    second.resolve(makeDashboard(42));
    await p2;

    first.reject(new Error("stale failure"));
    await p1;

    expect(useAppStore.getState().dashboard?.totalCommits).toBe(42);
    expect(useAppStore.getState().toast).toBeNull();
    expect(useAppStore.getState().loadingDashboard).toBe(false);
  });

  it("surfaces errors from loadInitial, refreshRepos, listBranches, and handleSyncProgress via toast", async () => {
    vi.mocked(api.checkGitAvailable).mockRejectedValueOnce(new Error("git check failed"));
    await useAppStore.getState().loadInitial();
    expect(useAppStore.getState().toast).toContain("git check failed");

    useAppStore.setState({ toast: null });
    vi.mocked(api.listRepos).mockRejectedValueOnce(new Error("repos failed"));
    await useAppStore.getState().refreshRepos();
    expect(useAppStore.getState().toast).toContain("repos failed");

    useAppStore.setState({ toast: null, selectedRepoIds: [] });
    vi.mocked(api.listBranches).mockRejectedValueOnce(new Error("branches failed"));
    useAppStore.getState().selectOnlyRepo(1);
    await vi.waitFor(() => {
      expect(useAppStore.getState().toast).toContain("branches failed");
    });

    useAppStore.setState({ toast: null });
    vi.mocked(api.listRepos).mockRejectedValueOnce(new Error("sync refresh failed"));
    useAppStore.getState().handleSyncProgress({
      repoId: 1,
      stage: "done",
      processedCommits: 5,
      message: "done",
    });
    await vi.waitFor(() => {
      expect(useAppStore.getState().toast).toContain("sync refresh failed");
    });
  });
});

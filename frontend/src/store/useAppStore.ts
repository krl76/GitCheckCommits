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

export function isCommitsOnlySelection(repos: Repository[], selectedRepoIds: number[]): boolean {
  if (selectedRepoIds.length === 0) return false;
  const selected = repos.filter((r) => selectedRepoIds.includes(r.id));
  return selected.length > 0 && selected.every((r) => r.cloneMode === "commits_only");
}

let dashboardRequestId = 0;
let branchesRequestId = 0;

export const useAppStore = create<AppStoreState>((set, get) => {
  const fetchBranches = (repoIds: number[]) => {
    const reqId = ++branchesRequestId;
    if (repoIds.length === 0) {
      set({ branches: [] });
      return;
    }
    void api
      .listBranches(repoIds)
      .then((branches) => {
        if (reqId === branchesRequestId) {
          set({ branches });
        }
      })
      .catch((err) => {
        if (reqId === branchesRequestId) {
          set({ toast: String(err) });
        }
      });
  };

  return {
  gitStatus: null,
  settings: { theme: "dark", avatarsOnlineEnabled: true, gitBinaryPath: "" },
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
    try {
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
    } catch (err) {
      set({ toast: String(err) });
    }
  },

  refreshRepos: async () => {
    try {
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
      const selectedRepos = repos.filter((r) => selected.includes(r.id));
      const commitsOnly = selectedRepos.length > 0 && selectedRepos.every((r) => r.cloneMode === "commits_only");
      const branches = selected.length > 0 ? await api.listBranches(selected) : [];
      set((state) => ({
        repos,
        workspaces,
        aliases,
        selectedRepoIds: selected,
        branches,
        metric: commitsOnly && state.metric !== "commits" ? "commits" : state.metric,
      }));
    } catch (err) {
      set({ toast: String(err) });
    }
  },

  refreshDashboard: async () => {
    const reqId = ++dashboardRequestId;
    const q = get().buildQuery();
    if (q.repoIds.length === 0) {
      set({ dashboard: null, loadingDashboard: false });
      return;
    }
    set({ loadingDashboard: true });
    try {
      const dashboard = await api.getDashboard(q);
      if (reqId !== dashboardRequestId) return;
      set({ dashboard, loadingDashboard: false });
    } catch (err) {
      if (reqId !== dashboardRequestId) return;
      set({ loadingDashboard: false, toast: String(err) });
    }
  },

  toggleRepoSelection: (repoId) => {
    const cur = get().selectedRepoIds;
    const next = cur.includes(repoId) ? cur.filter((id) => id !== repoId) : [...cur, repoId];
    const commitsOnly = isCommitsOnlySelection(get().repos, next);
    set((state) => ({
      selectedRepoIds: next,
      branchMode: "default",
      branchName: "",
      fromUnix: null,
      toUnix: null,
      periodPreset: "all",
      metric: commitsOnly && state.metric !== "commits" ? "commits" : state.metric,
    }));
    fetchBranches(next);
    if (next.length === 0) {
      set({ dashboard: null });
    }
    void get().refreshDashboard();
  },

  selectOnlyRepo: (repoId) => {
    const next = [repoId];
    const commitsOnly = isCommitsOnlySelection(get().repos, next);
    set((state) => ({
      selectedRepoIds: next,
      branchMode: "default",
      branchName: "",
      fromUnix: null,
      toUnix: null,
      periodPreset: "all",
      metric: commitsOnly && state.metric !== "commits" ? "commits" : state.metric,
    }));
    fetchBranches(next);
    void get().refreshDashboard();
  },

  selectWorkspace: (ws) => {
    const commitsOnly = isCommitsOnlySelection(get().repos, ws.repoIds);
    set((state) => ({
      selectedRepoIds: ws.repoIds,
      branchMode: "default",
      branchName: "",
      fromUnix: null,
      toUnix: null,
      periodPreset: "all",
      metric: commitsOnly && state.metric !== "commits" ? "commits" : state.metric,
    }));
    fetchBranches(ws.repoIds);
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
      void get()
        .refreshRepos()
        .then(() => get().refreshDashboard())
        .catch((err) => set({ toast: String(err) }));
    }
  },
  };
});

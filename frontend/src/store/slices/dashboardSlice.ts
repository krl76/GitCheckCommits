import { api } from "../../api/client";
import { computePeriodBounds } from "../../utils/format";
import type { AppSliceCreator, DashboardSlice } from "../types";

let dashboardRequestId = 0;
let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
const SEARCH_DEBOUNCE_MS = 200;

function clearSearchDebounce() {
  if (searchDebounceTimer !== null) {
    clearTimeout(searchDebounceTimer);
    searchDebounceTimer = null;
  }
}

export const createDashboardSlice: AppSliceCreator<DashboardSlice> = (set, get) => ({
  branchMode: "default",
  branchName: "",
  periodPreset: "all",
  fromUnix: null,
  toUnix: null,
  metric: "commits",
  granularity: "auto",
  excludeMerges: true,
  firstParent: false,
  noiseFilterEnabled: true,
  hideNoiseOnlyCommits: false,
  searchAuthor: "",
  dashboard: null,
  loadingDashboard: false,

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
      timezoneMode: s.settings.timezoneMode === "author" ? "author" : "utc",
      firstParent: s.firstParent,
    };
  },

  refreshDashboard: async () => {
    clearSearchDebounce();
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

  setFirstParent: (firstParent) => {
    set({ firstParent });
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
    clearSearchDebounce();
    searchDebounceTimer = setTimeout(() => {
      searchDebounceTimer = null;
      void get().refreshDashboard();
    }, SEARCH_DEBOUNCE_MS);
  },
});

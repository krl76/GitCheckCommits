import { api } from "../../api/client";
import type { RepoGroup } from "../../api/types";
import { type AppSliceCreator, isCommitsOnlySelection, type ReposSlice, type Translator } from "../types";

let branchesRequestId = 0;

export const createReposSlice =
  (tr: Translator): AppSliceCreator<ReposSlice> =>
  (set, get) => {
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

    const refreshRepoListOnly = async () => {
      const [repos, repoGroups] = await Promise.all([api.listRepos(), api.listRepoGroups()]);
      set({ repos, repoGroups });
    };

    return {
      repos: [],
      repoGroups: [],
      selectedRepoIds: [],
      workspaces: [],
      branches: [],
      syncProgress: {},

      refreshRepos: async () => {
        try {
          const [repos, repoGroups, workspaces, aliases, profiles, unifiedProfiles] = await Promise.all([
            api.listRepos(),
            api.listRepoGroups(),
            api.listWorkspaces(),
            api.listAliases(),
            api.listGitHubProfiles(),
            api.listUnifiedProfiles().catch(() => []),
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
            repoGroups,
            workspaces,
            aliases,
            profiles,
            unifiedProfiles,
            selectedRepoIds: selected,
            branches,
            metric: commitsOnly && state.metric !== "commits" ? "commits" : state.metric,
          }));
        } catch (err) {
          set({ toast: String(err) });
        }
      },

      toggleRepoSelection: (repoId) => {
        const cur = get().selectedRepoIds;
        const next = cur.includes(repoId) ? cur.filter((id) => id !== repoId) : [...cur, repoId];
        const commitsOnly = isCommitsOnlySelection(get().repos, next);
        set((state) => ({
          viewMode: "dashboard",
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

      toggleGroupSelection: (groupId) => {
        const memberIds = get()
          .repos.filter((r) => (r.groupId ?? null) === groupId)
          .map((r) => r.id);
        if (memberIds.length === 0) return;
        const cur = get().selectedRepoIds;
        const curSet = new Set(cur);
        const allSelected = memberIds.every((id) => curSet.has(id));
        const memberSet = new Set(memberIds);
        const next = allSelected
          ? cur.filter((id) => !memberSet.has(id))
          : [...cur, ...memberIds.filter((id) => !curSet.has(id))];
        set({
          viewMode: "dashboard",
          selectedRepoIds: next,
          branchMode: "default",
          branchName: "",
          fromUnix: null,
          toUnix: null,
          periodPreset: "all",
        });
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
          viewMode: "dashboard",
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
          viewMode: "dashboard",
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

      createRepoGroup: async (name, color = "", memberRepoIds = []) => {
        const trimmed = name.trim();
        if (!trimmed) return null;
        let created: RepoGroup | null = null;
        try {
          created = await api.createRepoGroup(trimmed, color);
          if (memberRepoIds.length > 0) {
            await api.moveRepos(created.id, memberRepoIds);
          }
          await refreshRepoListOnly();
          return created;
        } catch (err) {
          if (created) {
            await refreshRepoListOnly();
          }
          set({ toast: String(err) });
          return null;
        }
      },

      updateRepoGroup: async (id, patch) => {
        const snapshot = get().repoGroups;
        const existing = snapshot.find((g) => g.id === id);
        if (!existing) return;
        const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
        if (!nextName) return;
        const next: RepoGroup = {
          id: existing.id,
          name: nextName,
          color: patch.color ?? existing.color,
          collapsed: patch.collapsed ?? existing.collapsed,
          sortOrder: existing.sortOrder,
          createdAt: existing.createdAt,
        };
        set({ repoGroups: snapshot.map((g) => (g.id === id ? next : g)) });
        try {
          await api.updateRepoGroup(id, next.name, next.color, next.collapsed);
        } catch (err) {
          set({ repoGroups: snapshot, toast: String(err) });
        }
      },

      deleteRepoGroup: async (id) => {
        try {
          await api.deleteRepoGroup(id);
          set((state) => ({
            repoGroups: state.repoGroups.filter((g) => g.id !== id),
            repos: state.repos.map((r) => (r.groupId === id ? { ...r, groupId: null } : r)),
          }));
          await refreshRepoListOnly();
        } catch (err) {
          set({ toast: String(err) });
        }
      },

      reorderRepoGroups: async (groupIds) => {
        const snapshot = get().repoGroups;
        const byId = new Map(snapshot.map((g) => [g.id, g]));
        const seen = new Set<number>();
        const reordered: RepoGroup[] = [];
        for (const id of groupIds) {
          const g = byId.get(id);
          if (g && !seen.has(id)) {
            seen.add(id);
            reordered.push(g);
          }
        }
        for (const g of snapshot) {
          if (!seen.has(g.id)) {
            reordered.push(g);
          }
        }
        const next = reordered.map((g, idx) => ({ ...g, sortOrder: idx }));
        set({ repoGroups: next });
        try {
          await api.reorderRepoGroups(groupIds);
        } catch (err) {
          set({ repoGroups: snapshot, toast: String(err) });
        }
      },

      moveRepos: async (groupId, orderedRepoIds) => {
        const snapshot = get().repos;
        const orderById = new Map<number, number>();
        orderedRepoIds.forEach((id, idx) => {
          if (!orderById.has(id)) {
            orderById.set(id, idx);
          }
        });
        const updated = snapshot.map((r) => {
          const order = orderById.get(r.id);
          if (order === undefined) return r;
          return { ...r, groupId, sortOrder: order };
        });
        updated.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
        set({ repos: updated });
        try {
          await api.moveRepos(groupId, orderedRepoIds);
        } catch (err) {
          set({ repos: snapshot, toast: String(err) });
        }
      },

      autoGroupReposByOwner: async () => {
        try {
          const count = await api.autoGroupReposByOwner();
          await refreshRepoListOnly();
          if (count > 0) {
            set({ toast: tr("groupedReposToast", { count }) });
          }
        } catch (err) {
          set({ toast: String(err) });
        }
      },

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
  };

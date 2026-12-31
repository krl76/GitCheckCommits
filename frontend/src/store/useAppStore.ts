import { create } from "zustand";
import { api } from "../api/client";
import type { UISession, ViewMode } from "../api/types";
import { translate, type TranslationKey } from "../i18n";
import { createDashboardSlice } from "./slices/dashboardSlice";
import { createProfilesSlice } from "./slices/profilesSlice";
import { createReposSlice } from "./slices/reposSlice";
import { createSettingsSlice } from "./slices/settingsSlice";
import { createUpdatesSlice } from "./slices/updatesSlice";
import { type AppStoreState, isCommitsOnlySelection, isStaleSync } from "./types";

export { isCommitsOnlySelection, isStaleSync };
export type { AppStoreState };

const STALE_CHECK_COOLDOWN_MS = 60_000;
const ACTIVE_SYNC_STAGES = new Set(["cloning", "fetching", "indexing"]);

let lastStaleCheckAt = 0;
let staleRefreshRunning = false;

export const useAppStore = create<AppStoreState>((set, get, apiStore) => {
  const tr = (key: TranslationKey, vars?: Record<string, string | number>): string => {
    let msg = translate(get().settings.language, key);
    if (vars) {
      for (const [name, value] of Object.entries(vars)) {
        msg = msg.replaceAll(`{${name}}`, String(value));
      }
    }
    return msg;
  };

  return {
    ...createSettingsSlice(set, get, apiStore),
    ...createDashboardSlice(set, get, apiStore),
    ...createReposSlice(tr)(set, get, apiStore),
    ...createProfilesSlice(tr)(set, get, apiStore),
    ...createUpdatesSlice(tr)(set, get, apiStore),

    refreshStaleData: async (forceCheck = false) => {
      if (staleRefreshRunning) return;
      const nowMs = Date.now();
      if (!forceCheck && lastStaleCheckAt > 0 && nowMs - lastStaleCheckAt < STALE_CHECK_COOLDOWN_MS) {
        return;
      }
      lastStaleCheckAt = nowMs;
      staleRefreshRunning = true;

      try {
        const nowSec = Math.floor(nowMs / 1000);
        const state = get();

        const staleRepoIds = state.repos
          .filter((r) => {
            const stage = state.syncProgress[r.id]?.stage;
            if (stage && ACTIVE_SYNC_STAGES.has(stage)) return false;
            return isStaleSync(r.lastSyncedAt, nowSec);
          })
          .map((r) => r.id);

        const staleProfileIds = state.profiles
          .filter((p) => !state.syncingProfileIds[p.id] && isStaleSync(p.lastSyncedAt, nowSec))
          .map((p) => p.id);

        const repoSyncPromise =
          staleRepoIds.length > 0 && typeof api.syncRepos === "function"
            ? Promise.resolve(api.syncRepos(staleRepoIds)).catch(() => {})
            : Promise.resolve();

        const profileSyncPromise = (async () => {
          for (const profileId of staleProfileIds) {
            await get().syncGitHubProfile(profileId, true);
          }
        })();

        await Promise.all([repoSyncPromise, profileSyncPromise]);
      } finally {
        staleRefreshRunning = false;
      }
    },

    loadInitial: async () => {
      try {
        const sessionPromise: Promise<UISession | null> =
          typeof api.getUISession === "function"
            ? api.getUISession().catch(() => null as UISession | null)
            : Promise.resolve(null);
        const [
          gitStatus,
          settings,
          repos,
          repoGroups,
          workspaces,
          aliases,
          noiseRules,
          profiles,
          unifiedProfiles,
          appVersion,
          savedSession,
        ] = await Promise.all([
          api.checkGitAvailable(),
          api.getSettings(),
          api.listRepos(),
          api.listRepoGroups(),
          api.listWorkspaces(),
          api.listAliases(),
          api.listNoiseRules(),
          api.listGitHubProfiles(),
          api.listUnifiedProfiles().catch(() => []),
          api.getAppVersion().catch(() => "dev"),
          sessionPromise,
        ]);
        get().applyTheme(settings.theme, settings.customTheme);
        let selected = repos.length > 0 ? [repos[0].id] : [];
        let restoredViewMode: ViewMode = "dashboard";
        let restoredProfileIds: number[] = [];
        let restoredUnifiedId: number | null = null;
        if (savedSession) {
          const validRepoIds = (savedSession.selectedRepoIds ?? []).filter((id) => repos.some((r) => r.id === id));
          if (validRepoIds.length > 0) selected = validRepoIds;
          restoredProfileIds = (savedSession.selectedProfileIds ?? []).filter((id) => profiles.some((p) => p.id === id));
          restoredUnifiedId = unifiedProfiles.find((u) => u.id === savedSession.activeUnifiedProfileId)?.id ?? null;
          const savedMode = savedSession.viewMode;
          if (savedMode === "dashboard") {
            restoredViewMode = "dashboard";
          } else if (savedMode === "profile" && restoredProfileIds.length >= 1) {
            restoredViewMode = "profile";
          } else if (savedMode === "compare-profiles" && restoredProfileIds.length >= 2) {
            restoredViewMode = "compare-profiles";
          } else if (savedMode === "unified-profile" && restoredUnifiedId !== null) {
            restoredViewMode = "unified-profile";
          }
        }
        const branches = selected.length > 0 ? await api.listBranches(selected) : [];
        set({
          gitStatus,
          settings,
          repos,
          repoGroups,
          selectedRepoIds: selected,
          workspaces,
          branches,
          aliases,
          noiseRules,
          profiles,
          unifiedProfiles,
          selectedProfileIds: restoredProfileIds,
          activeUnifiedProfileId: restoredUnifiedId,
          viewMode: restoredViewMode,
          appVersion,
        });
        const profileIdsToLoad = new Set<number>();
        if (restoredViewMode === "profile" || restoredViewMode === "compare-profiles") {
          for (const pid of restoredProfileIds) profileIdsToLoad.add(pid);
        } else if (restoredViewMode === "unified-profile" && restoredUnifiedId !== null) {
          const unified = unifiedProfiles.find((u) => u.id === restoredUnifiedId);
          for (const memberId of unified?.memberIds ?? []) profileIdsToLoad.add(memberId);
        }
        if (profileIdsToLoad.size > 0 && typeof api.getGitHubProfileDetail === "function") {
          await Promise.all(
            Array.from(profileIdsToLoad).map((pid) =>
              api
                .getGitHubProfileDetail(pid)
                .then((detail) => {
                  set((state) => ({
                    profileDetails: { ...state.profileDetails, [pid]: detail },
                  }));
                })
                .catch((err) => set({ toast: String(err) })),
            ),
          );
        }
        if (selected.length > 0) {
          await get().refreshDashboard();
        }
        if (settings.autoCheckUpdates !== false && appVersion !== "dev") {
          void get().checkForUpdate(true);
        }
        void get().refreshStaleData(true);
      } catch (err) {
        set({ toast: String(err) });
      }
    },
  };
});

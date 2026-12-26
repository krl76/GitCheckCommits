import { create } from "zustand";
import { api } from "../api/client";
import type { UISession, ViewMode } from "../api/types";
import { translate, type TranslationKey } from "../i18n";
import { createDashboardSlice } from "./slices/dashboardSlice";
import { createProfilesSlice } from "./slices/profilesSlice";
import { createReposSlice } from "./slices/reposSlice";
import { createSettingsSlice } from "./slices/settingsSlice";
import { createUpdatesSlice } from "./slices/updatesSlice";
import { type AppStoreState, isCommitsOnlySelection } from "./types";

export { isCommitsOnlySelection };
export type { AppStoreState };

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
        if (selected.length > 0) {
          await get().refreshDashboard();
        }
        if (settings.autoCheckUpdates !== false && appVersion !== "dev") {
          void get().checkForUpdate(true);
        }
      } catch (err) {
        set({ toast: String(err) });
      }
    },
  };
});

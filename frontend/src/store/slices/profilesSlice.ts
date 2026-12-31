import { api } from "../../api/client";
import type { GitHubProfileDetail, ViewMode } from "../../api/types";
import type { AppSliceCreator, ProfilesSlice, Translator } from "../types";

let deviceFlowSeq = 0;

export const createProfilesSlice =
  (tr: Translator): AppSliceCreator<ProfilesSlice> =>
  (set, get) => ({
    profiles: [],
    selectedProfileIds: [],
    unifiedProfiles: [],
    activeUnifiedProfileId: null,
    profileDetails: {},
    syncingProfileIds: {},
    deviceFlow: null,
    deviceFlowBusy: false,
    deviceFlowError: null,

    addGitHubProfile: async (loginOrUrl, token, isSelf) => {
      try {
        const created = await api.addGitHubProfile(loginOrUrl, token, isSelf);
        const profiles = await api.listGitHubProfiles();
        set({ profiles });
        get().selectOnlyProfile(created.id);
        return created;
      } catch (err) {
        set({ toast: String(err) });
        return null;
      }
    },

    addGitLabProfile: async (usernameOrUrl, token, isSelf) => {
      try {
        const created = await api.addGitLabProfile(usernameOrUrl, token, isSelf);
        const profiles = await api.listGitHubProfiles();
        set({ profiles });
        get().selectOnlyProfile(created.id);
        return created;
      } catch (err) {
        set({ toast: String(err) });
        return null;
      }
    },

    syncGitHubProfile: async (id, silent = false) => {
      if (get().syncingProfileIds[id]) return;
      set((state) => ({ syncingProfileIds: { ...state.syncingProfileIds, [id]: true } }));
      try {
        const detail = await api.syncGitHubProfile(id);
        const profiles = await api.listGitHubProfiles();
        set((state) => ({
          profiles,
          profileDetails: { ...state.profileDetails, [id]: detail },
          syncingProfileIds: { ...state.syncingProfileIds, [id]: false },
        }));
      } catch (err) {
        set((state) => ({
          syncingProfileIds: { ...state.syncingProfileIds, [id]: false },
          ...(silent ? {} : { toast: String(err) }),
        }));
        try {
          const profiles = await api.listGitHubProfiles();
          set({ profiles });
        } catch {
          // Keep the sync error toast visible.
        }
      }
    },

    updateGitHubProfileToken: async (profileId, token) => {
      set((state) => ({ syncingProfileIds: { ...state.syncingProfileIds, [profileId]: true } }));
      try {
        const detail = await api.updateGitHubProfileToken(profileId, token);
        const profiles = await api.listGitHubProfiles();
        set((state) => ({
          profiles,
          profileDetails: { ...state.profileDetails, [profileId]: detail },
          syncingProfileIds: { ...state.syncingProfileIds, [profileId]: false },
          toast: tr(token.trim() ? "githubTokenUpdated" : "githubTokenRemoved"),
        }));
      } catch (err) {
        set((state) => ({
          syncingProfileIds: { ...state.syncingProfileIds, [profileId]: false },
          toast: String(err),
        }));
      }
    },

    removeGitHubProfile: async (id) => {
      try {
        await api.removeGitHubProfile(id);
        set((state) => {
          const nextProfiles = state.profiles.filter((p) => p.id !== id);
          const nextSelected = state.selectedProfileIds.filter((pid) => pid !== id);
          const nextDetails = { ...state.profileDetails };
          delete nextDetails[id];
          let nextViewMode = state.viewMode;
          if (state.viewMode !== "dashboard") {
            if (nextSelected.length === 0) {
              nextViewMode = "dashboard";
            } else if (nextSelected.length === 1) {
              nextViewMode = "profile";
            } else {
              nextViewMode = "compare-profiles";
            }
          }
          return {
            profiles: nextProfiles,
            selectedProfileIds: nextSelected,
            profileDetails: nextDetails,
            viewMode: nextViewMode,
          };
        });
      } catch (err) {
        set({ toast: String(err) });
      }
    },

    setSelfGitHubProfile: async (id) => {
      try {
        await api.setSelfGitHubProfile(id);
        const profiles = await api.listGitHubProfiles();
        set((state) => {
          const nextDetails: Record<number, GitHubProfileDetail> = {};
          for (const [k, d] of Object.entries(state.profileDetails)) {
            const numId = Number(k);
            nextDetails[numId] = {
              ...d,
              profile: { ...d.profile, isSelf: numId === id },
            };
          }
          return { profiles, profileDetails: nextDetails };
        });
      } catch (err) {
        set({ toast: String(err) });
      }
    },

    startGitHubDeviceFlow: async () => {
      const seq = ++deviceFlowSeq;
      set({ deviceFlowBusy: true, deviceFlowError: null });
      try {
        const resp = await api.startGitHubDeviceFlow();
        if (seq !== deviceFlowSeq) return;
        set({ deviceFlow: resp, deviceFlowBusy: true, deviceFlowError: null });
        void api
          .completeGitHubDeviceFlow(resp.deviceCode, resp.interval)
          .then(async (profile) => {
            if (seq !== deviceFlowSeq) return;
            set({ deviceFlow: null, deviceFlowBusy: false, deviceFlowError: null });
            await get().refreshRepos();
            get().selectOnlyProfile(profile.id);
            set({ toast: tr("signedInAsToast", { login: profile.login }) });
          })
          .catch((err) => {
            if (seq !== deviceFlowSeq) return;
            const msg = String(err);
            set({ deviceFlow: null, deviceFlowBusy: false, deviceFlowError: msg, toast: msg });
          });
      } catch (err) {
        if (seq !== deviceFlowSeq) return;
        const msg = String(err);
        set({ deviceFlow: null, deviceFlowBusy: false, deviceFlowError: msg, toast: msg });
      }
    },

    startGitLabDeviceFlow: async () => {
      const seq = ++deviceFlowSeq;
      set({ deviceFlowBusy: true, deviceFlowError: null });
      try {
        const resp = await api.startGitLabDeviceFlow();
        if (seq !== deviceFlowSeq) return;
        set({ deviceFlow: resp, deviceFlowBusy: true, deviceFlowError: null });
        void api
          .completeGitLabDeviceFlow(resp.deviceCode, resp.interval)
          .then(async (profile) => {
            if (seq !== deviceFlowSeq) return;
            set({ deviceFlow: null, deviceFlowBusy: false, deviceFlowError: null });
            await get().refreshRepos();
            get().selectOnlyProfile(profile.id);
            set({ toast: tr("signedInAsToast", { login: profile.login }) });
          })
          .catch((err) => {
            if (seq !== deviceFlowSeq) return;
            const msg = String(err);
            set({ deviceFlow: null, deviceFlowBusy: false, deviceFlowError: msg, toast: msg });
          });
      } catch (err) {
        if (seq !== deviceFlowSeq) return;
        const msg = String(err);
        set({ deviceFlow: null, deviceFlowBusy: false, deviceFlowError: msg, toast: msg });
      }
    },

    cancelGitHubDeviceFlow: () => {
      deviceFlowSeq++;
      set({ deviceFlow: null, deviceFlowBusy: false, deviceFlowError: null });
      void Promise.resolve(api.cancelGitHubDeviceFlow()).catch(() => {});
    },

    selectOnlyProfile: (id) => {
      set({ selectedProfileIds: [id], activeUnifiedProfileId: null, viewMode: "profile" });
      if (!get().profileDetails[id]) {
        void api
          .getGitHubProfileDetail(id)
          .then((detail) => {
            set((state) => ({
              profileDetails: { ...state.profileDetails, [id]: detail },
            }));
          })
          .catch((err) => set({ toast: String(err) }));
      }
    },

    toggleProfileSelection: (id) => {
      const cur = get().selectedProfileIds;
      const next = cur.includes(id) ? cur.filter((pid) => pid !== id) : [...cur, id];
      const nextViewMode: ViewMode =
        next.length === 0 ? "dashboard" : next.length === 1 ? "profile" : "compare-profiles";
      set({ selectedProfileIds: next, activeUnifiedProfileId: null, viewMode: nextViewMode });
      const cache = get().profileDetails;
      for (const pid of next) {
        if (!cache[pid]) {
          void api
            .getGitHubProfileDetail(pid)
            .then((detail) => {
              set((state) => ({
                profileDetails: { ...state.profileDetails, [pid]: detail },
              }));
            })
            .catch((err) => set({ toast: String(err) }));
        }
      }
    },

    createUnifiedProfile: async (displayName, memberIds) => {
      const trimmed = displayName.trim();
      if (!trimmed || memberIds.length < 2) return null;
      try {
        const created = await api.createUnifiedProfile(trimmed, memberIds);
        const unifiedProfiles = await api.listUnifiedProfiles().catch(() => []);
        set({ unifiedProfiles });
        get().selectUnifiedProfile(created.id);
        return created;
      } catch (err) {
        set({ toast: String(err) });
        return null;
      }
    },

    deleteUnifiedProfile: async (id) => {
      try {
        await api.deleteUnifiedProfile(id);
        const wasActive = get().activeUnifiedProfileId === id && get().viewMode === "unified-profile";
        if (wasActive) {
          set({ activeUnifiedProfileId: null, viewMode: "dashboard" });
        }
        const unifiedProfiles = await api.listUnifiedProfiles().catch(() => []);
        set({ unifiedProfiles });
      } catch (err) {
        set({ toast: String(err) });
      }
    },

    selectUnifiedProfile: (id) => {
      const unified = get().unifiedProfiles.find((u) => u.id === id);
      set({ activeUnifiedProfileId: id, viewMode: "unified-profile" });
      if (!unified) return;
      const cache = get().profileDetails;
      for (const memberId of unified.memberIds) {
        if (!cache[memberId]) {
          void api
            .getGitHubProfileDetail(memberId)
            .then((detail) => {
              set((state) => ({
                profileDetails: { ...state.profileDetails, [memberId]: detail },
              }));
            })
            .catch((err) => set({ toast: String(err) }));
        }
      }
    },
  });

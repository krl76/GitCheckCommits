import { api } from "../../api/client";
import type { AppSliceCreator, Translator, UpdatesSlice } from "../types";

export const createUpdatesSlice =
  (tr: Translator): AppSliceCreator<UpdatesSlice> =>
  (set, get) => ({
    appVersion: "dev",
    updateInfo: null,
    updateProgress: null,
    checkingUpdate: false,
    installingUpdate: false,
    updateDismissed: false,

    handleUpdateProgress: (p) => {
      if (p.stage === "error") {
        set({
          updateProgress: p,
          installingUpdate: false,
          toast: p.message || tr("updateFailedToast"),
        });
        return;
      }
      if (p.stage === "done") {
        set({ updateProgress: p, installingUpdate: false });
        return;
      }
      set({ updateProgress: p });
    },

    checkForUpdate: async (silent = false) => {
      set({ checkingUpdate: true });
      try {
        const info = await api.checkForUpdate();
        set((state) => ({
          updateInfo: info,
          updateDismissed: info.available ? false : state.updateDismissed,
          checkingUpdate: false,
        }));
        if (!silent) {
          set({
            toast: info.available
              ? tr("updateAvailableToast", { version: info.latestVersion })
              : tr("upToDateToast", { version: info.currentVersion }),
          });
        }
      } catch (err) {
        set({ checkingUpdate: false });
        if (!silent) {
          set({ toast: String(err) });
        }
      }
    },

    installUpdate: async () => {
      const info = get().updateInfo;
      if (!info) return;
      set({
        installingUpdate: true,
        updateProgress: { stage: "downloading", downloaded: 0, total: 0, percent: 0, message: "" },
      });
      try {
        await api.installUpdate(info);
      } catch (err) {
        set({ toast: String(err) });
      } finally {
        set({ installingUpdate: false });
      }
    },

    dismissUpdate: () => set({ updateDismissed: true }),
  });

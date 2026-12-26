import { applyThemeToDocument } from "../../utils/themes";
import type { AppSliceCreator, SettingsSlice } from "../types";

export const createSettingsSlice: AppSliceCreator<SettingsSlice> = (set, get) => ({
  gitStatus: null,
  settings: {
    theme: "dark",
    avatarsOnlineEnabled: true,
    gitBinaryPath: "",
    autoCheckUpdates: true,
    language: "en",
    customTheme: "",
    autoSyncIntervalMin: 0,
  },
  viewMode: "dashboard",
  aliases: null,
  noiseRules: [],
  toast: null,
  activeAuthorKey: null,

  setViewMode: (viewMode) => set({ viewMode }),
  setActiveAuthorKey: (activeAuthorKey) => set({ activeAuthorKey }),
  setToast: (toast) => set({ toast }),

  applyTheme: (theme, customTheme) => {
    applyThemeToDocument(theme, customTheme ?? get().settings.customTheme);
  },
});

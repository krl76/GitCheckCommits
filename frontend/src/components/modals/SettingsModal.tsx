import { useCallback, useEffect, useState } from "react";
import { Select } from "../common/Select";
import { Monitor, RotateCcw, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { api } from "../../api/client";
import { LANGUAGE_OPTIONS, useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import {
  DEFAULT_CUSTOM_THEME,
  THEME_PRESETS,
  contrastRatio,
  parseCustomTheme,
  type CustomThemeColors,
} from "../../utils/themes";

/* Pairs the theme editor can break on its own; derived tokens are re-solved by themes.ts, these are the user's explicit picks. */
const CONTRAST_PAIRS: {
  fg: keyof CustomThemeColors;
  bg: keyof CustomThemeColors;
  fgLabel: ColorLabelKey;
  bgLabel: ColorLabelKey;
}[] = [
  { fg: "textPrimary", bg: "bgCanvas", fgLabel: "colorText", bgLabel: "colorCanvas" },
  { fg: "textPrimary", bg: "bgSurface", fgLabel: "colorText", bgLabel: "colorSurface" },
  { fg: "textMuted", bg: "bgCanvas", fgLabel: "colorMuted", bgLabel: "colorCanvas" },
  { fg: "textMuted", bg: "bgElevated", fgLabel: "colorMuted", bgLabel: "colorElevated" },
];
import { UpdateProgressBar } from "../common/UpdateProgressBar";
import { Modal } from "./Modal";

type ColorLabelKey =
  | "colorCanvas"
  | "colorSurface"
  | "colorElevated"
  | "colorBorder"
  | "colorText"
  | "colorMuted"
  | "colorAccent"
  | "colorAccentHover"
  | "colorAdditions"
  | "colorDeletions";

const CUSTOM_COLOR_FIELDS: { key: keyof CustomThemeColors; labelKey: ColorLabelKey }[] = [
  { key: "bgCanvas", labelKey: "colorCanvas" },
  { key: "bgSurface", labelKey: "colorSurface" },
  { key: "bgElevated", labelKey: "colorElevated" },
  { key: "borderDefault", labelKey: "colorBorder" },
  { key: "textPrimary", labelKey: "colorText" },
  { key: "textMuted", labelKey: "colorMuted" },
  { key: "accentSolid", labelKey: "colorAccent" },
  { key: "accentSolidHover", labelKey: "colorAccentHover" },
  { key: "statAdd", labelKey: "colorAdditions" },
  { key: "statDel", labelKey: "colorDeletions" },
];

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const {
    settings,
    appVersion,
    updateInfo,
    updateProgress,
    checkingUpdate,
    installingUpdate,
    checkForUpdate,
    installUpdate,
    applyTheme,
    setToast,
  } = useAppStore(
    useShallow((s) => ({
      settings: s.settings,
      appVersion: s.appVersion,
      updateInfo: s.updateInfo,
      updateProgress: s.updateProgress,
      checkingUpdate: s.checkingUpdate,
      installingUpdate: s.installingUpdate,
      checkForUpdate: s.checkForUpdate,
      installUpdate: s.installUpdate,
      applyTheme: s.applyTheme,
      setToast: s.setToast,
    }))
  );

  const [theme, setTheme] = useState(settings.theme);
  const [customColors, setCustomColors] = useState<CustomThemeColors>(() =>
    parseCustomTheme(settings.customTheme)
  );
  const [language, setLanguage] = useState(settings.language || "en");
  const [avatarsOnline, setAvatarsOnline] = useState(settings.avatarsOnlineEnabled);
  const [gitBin, setGitBin] = useState(settings.gitBinaryPath);
  const [autoCheckUpdates, setAutoCheckUpdates] = useState(settings.autoCheckUpdates !== false);
  const [autoSyncIntervalMin, setAutoSyncIntervalMin] = useState(settings.autoSyncIntervalMin ?? 0);
  const [detectRenames, setDetectRenames] = useState(settings.detectRenames !== false);
  const [timezoneMode, setTimezoneMode] = useState<"utc" | "author">(settings.timezoneMode === "author" ? "author" : "utc");
  const [diagBusy, setDiagBusy] = useState(false);

  const handleCancel = useCallback(() => {
    applyTheme(settings.theme, settings.customTheme);
    onClose();
  }, [applyTheme, onClose, settings.customTheme, settings.theme]);

  useEffect(() => {
    if (open) {
      setTheme(settings.theme);
      setCustomColors(parseCustomTheme(settings.customTheme));
      setLanguage(settings.language || "en");
      setAvatarsOnline(settings.avatarsOnlineEnabled);
      setGitBin(settings.gitBinaryPath);
      setAutoCheckUpdates(settings.autoCheckUpdates !== false);
      setAutoSyncIntervalMin(settings.autoSyncIntervalMin ?? 0);
      setDetectRenames(settings.detectRenames !== false);
      setTimezoneMode(settings.timezoneMode === "author" ? "author" : "utc");
    }
  }, [open, settings]);

  if (!open) return null;

  const formattedVersion =
    appVersion === "dev" ? "dev" : appVersion.startsWith("v") ? appVersion : `v${appVersion}`;

  const handleSelectTheme = (id: string) => {
    setTheme(id);
    const serialized = id === "custom" ? JSON.stringify(customColors) : settings.customTheme;
    applyTheme(id, serialized);
  };

  const contrastIssues = CONTRAST_PAIRS.map((pair) => ({
    ...pair,
    ratio: contrastRatio(customColors[pair.fg], customColors[pair.bg]),
  })).filter((pair) => pair.ratio < 4.5);

  const handleCustomColorChange = (key: keyof CustomThemeColors, value: string) => {
    const nextColors: CustomThemeColors = { ...customColors, [key]: value };
    setCustomColors(nextColors);
    applyTheme("custom", JSON.stringify(nextColors));
  };

  const handleResetCustom = () => {
    const resetColors: CustomThemeColors = { ...DEFAULT_CUSTOM_THEME };
    setCustomColors(resetColors);
    applyTheme("custom", JSON.stringify(resetColors));
  };

  const handleExportDiagnostics = async () => {
    setDiagBusy(true);
    try {
      const path = await api.exportDiagnostics();
      if (path) setToast(`${t("savedTo")} ${path}`);
    } catch (err) {
      setToast(String(err));
    } finally {
      setDiagBusy(false);
    }
  };

  const handleSave = async () => {
    const next = {
      theme,
      avatarsOnlineEnabled: avatarsOnline,
      gitBinaryPath: gitBin.trim(),
      autoCheckUpdates,
      language,
      customTheme: theme === "custom" ? JSON.stringify(customColors) : settings.customTheme ?? "",
      autoSyncIntervalMin,
      detectRenames,
      timezoneMode,
    };
    try {
      await api.saveSettings(next);
      useAppStore.setState({ settings: next });
      applyTheme(next.theme, next.customTheme);
      const gitStatus = await api.checkGitAvailable();
      useAppStore.setState({ gitStatus });
      setToast(t("settingsSaved"));
      onClose();
    } catch (err) {
      setToast(String(err));
    }
  };

  return (
    <Modal open={open} onClose={handleCancel} title={t("settingsTitle")} panelClassName="max-w-lg">
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold">{t("settingsTitle")}</h2>
          <button
            type="button"
            onClick={handleCancel}
            aria-label={t("close")}
            className="min-h-7 px-2 text-xs rounded-md hover:bg-[var(--bg-elevated)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <span id="settings-language-label" className="block mb-1 text-[var(--text-muted)]">
              {t("language")}
            </span>
            <Select
              labelledBy="settings-language-label"
              className="w-full"
              value={language}
              onChange={(v) => setLanguage(v)}
              options={LANGUAGE_OPTIONS.map((opt) => ({ value: opt.code, label: opt.label }))}
            />
          </div>

          <div className="space-y-2">
            <label className="block text-[var(--text-muted)]">{t("theme")}</label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {THEME_PRESETS.map((preset) => {
                const selected = theme === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectTheme(preset.id)}
                    className={`min-h-8 px-3 text-xs rounded-md flex items-center gap-2 border text-left transition-colors ${
                      selected
                        ?"border-[var(--accent)] bg-[var(--accent-quiet)]"
                        : "border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    <span className="flex items-center -space-x-1 shrink-0" aria-hidden="true">
                      <span
                        className="w-3 h-3 rounded-full border border-white/20"
                        style={{ backgroundColor: preset.colors.bgCanvas }}
                      />
                      <span
                        className="w-3 h-3 rounded-full border border-white/20"
                        style={{ backgroundColor: preset.colors.bgSurface }}
                      />
                      <span
                        className="w-3 h-3 rounded-full border border-white/20"
                        style={{ backgroundColor: preset.colors.accentSolid }}
                      />
                    </span>
                    <span className="truncate font-medium">{preset.label}</span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => handleSelectTheme("system")}
                className={`min-h-8 px-3 text-xs rounded-md flex items-center gap-2 border text-left transition-colors ${
                  theme ==="system"
                    ?"border-[var(--accent)] bg-[var(--accent-quiet)]"
                    : "border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <Monitor className="w-4 h-4 shrink-0 text-[var(--text-muted)]" />
                <span className="truncate font-medium">{t("systemTheme")}</span>
              </button>

              <button
                type="button"
                onClick={() => handleSelectTheme("custom")}
                className={`min-h-8 px-3 text-xs rounded-md flex items-center gap-2 border text-left transition-colors ${
                  theme ==="custom"
                    ?"border-[var(--accent)] bg-[var(--accent-quiet)]"
                    : "border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]"
                }`}
              >
                <span className="flex items-center -space-x-1 shrink-0" aria-hidden="true">
                  <span
                    className="w-3 h-3 rounded-full border border-white/20"
                    style={{ backgroundColor: customColors.bgCanvas }}
                  />
                  <span
                    className="w-3 h-3 rounded-full border border-white/20"
                    style={{ backgroundColor: customColors.bgSurface }}
                  />
                  <span
                    className="w-3 h-3 rounded-full border border-white/20"
                    style={{ backgroundColor: customColors.accentSolid }}
                  />
                </span>
                <span className="truncate font-medium">{t("customTheme")}</span>
              </button>
            </div>

            {theme ==="custom" && (
              <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[var(--text-primary)]">{t("customTheme")}</span>
                  <button
                    type="button"
                    onClick={handleResetCustom}
                    className="min-h-7 min-w-7 p-0 text-xs rounded-md gap-1 border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center justify-center"
                  >
                    <RotateCcw className="w-3 h-3" />
                    {t("resetToDark")}
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {CUSTOM_COLOR_FIELDS.map(({ key, labelKey }) => (
                    <label key={key} className="flex items-center gap-1 cursor-pointer">
                      <input
                        type="color"
                        value={customColors[key]}
                        onChange={(e) => handleCustomColorChange(key, e.target.value)}
                        aria-label={t(labelKey)}
                        className="w-6 h-6 p-0 border border-[var(--border-default)] rounded cursor-pointer bg-transparent shrink-0"
                      />
                      <span className="text-2xs text-[var(--text-muted)] truncate">{t(labelKey)}</span>
                    </label>
                  ))}
                </div>
                {contrastIssues.length > 0 && (
                  <div role="status" className="space-y-0.5 text-2xs text-[var(--stat-warn)]">
                    {contrastIssues.map((issue) => (
                      <div key={`${issue.fg}-${issue.bg}`}>
                        {t(issue.fgLabel)} / {t(issue.bgLabel)} — {issue.ratio.toFixed(2)}:1 · {t("contrastBelowAA")}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={avatarsOnline}
              onChange={(e) => setAvatarsOnline(e.target.checked)}
              className="accent-[var(--accent-solid)]"
            />
            <span>{t("avatarsOnline")}</span>
          </label>

          <label className="flex items-center gap-2 cursor-pointer" title={t("detectRenamesHint")}>
            <input
              type="checkbox"
              checked={detectRenames}
              onChange={(e) => setDetectRenames(e.target.checked)}
              className="accent-[var(--accent-solid)]"
            />
            <span>{t("detectRenames")}</span>
          </label>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={autoCheckUpdates}
              onChange={(e) => setAutoCheckUpdates(e.target.checked)}
              className="accent-[var(--accent-solid)]"
            />
            <span>{t("autoCheckUpdates")}</span>
          </label>

          <div>
            <span id="settings-timezone-label" className="block mb-1 text-[var(--text-muted)]">
              {t("timezoneLabel")}
            </span>
            <Select
              labelledBy="settings-timezone-label"
              className="w-full"
              value={timezoneMode}
              onChange={(v) => setTimezoneMode(v === "author" ? "author" : "utc")}
              options={[
                { value: "utc", label: t("timezoneUtc") },
                { value: "author", label: t("timezoneAuthor") },
              ]}
            />
          </div>

          <div>
            <span id="settings-auto-sync-label" className="block mb-1 text-[var(--text-muted)]">
              {t("autoSync")}
            </span>
            <Select
              labelledBy="settings-auto-sync-label"
              className="w-full"
              value={String(autoSyncIntervalMin)}
              onChange={(v) => setAutoSyncIntervalMin(Number(v))}
              options={[
                { value: "0", label: t("autoSyncOff") },
                { value: "15", label: t("autoSync15m") },
                { value: "30", label: t("autoSync30m") },
                { value: "60", label: t("autoSync60m") },
              ]}
            />
          </div>

          <div>
            <label className="block mb-1 text-[var(--text-muted)]">{t("gitBinaryPath")}</label>
            <input
              value={gitBin}
              onChange={(e) => setGitBin(e.target.value)}
              placeholder="git"
              className="min-h-8 px-3 text-xs rounded-md w-full bg-[var(--bg-canvas)] border border-[var(--border-control)] font-mono"
            />
          </div>

          <div className="pt-2 border-t border-[var(--border-default)] space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium">{t("updates")}</div>
                <div className="text-[var(--text-muted)]">{t("currentVersion")} {formattedVersion}</div>
              </div>
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={() => void checkForUpdate(false)}
                className="min-h-7 px-2 text-xs rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
              >
                {checkingUpdate ? t("checking") : t("checkForUpdates")}
              </button>
            </div>
            <button
              type="button"
              disabled={diagBusy}
              onClick={() => void handleExportDiagnostics()}
              className="min-h-7 px-2 text-xs rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] disabled:opacity-50"
            >
              {diagBusy ? t("exportingDiagnostics") : t("exportDiagnostics")}
            </button>
            {updateInfo?.available && (
              <div className="rounded bg-[var(--accent-solid)]/10 border border-[var(--accent-solid)]/40 px-2 py-2 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span>
                    {t("updateAvailable")} {updateInfo.latestVersion}
                  </span>
                  <button
                    type="button"
                    disabled={installingUpdate}
                    onClick={() => void installUpdate()}
                    className="min-h-7 px-2 text-xs rounded-md bg-[var(--accent-solid)] text-[var(--accent-fg)] font-medium disabled:opacity-50"
                  >
                    {installingUpdate ? t("updating") : t("updateAndRestart")}
                  </button>
                </div>
                {installingUpdate && updateProgress && <UpdateProgressBar progress={updateProgress} />}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={handleCancel}
            className="min-h-8 px-3 text-xs rounded-md border border-[var(--border-default)]"
          >
            {t("cancel")}
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            className="min-h-8 px-3 text-xs rounded-md bg-[var(--accent-solid)] text-[var(--accent-fg)] font-medium"
          >
            {t("save")}
          </button>
        </div>
      </div>
    </Modal>
  );
}

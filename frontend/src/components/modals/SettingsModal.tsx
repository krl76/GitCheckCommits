import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { api } from "../../api/client";
import { useAppStore } from "../../store/useAppStore";
import { useEscapeKey } from "./useEscapeKey";

export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { settings, applyTheme, setToast } = useAppStore();
  const [theme, setTheme] = useState(settings.theme);
  const [avatarsOnline, setAvatarsOnline] = useState(settings.avatarsOnlineEnabled);
  const [gitBin, setGitBin] = useState(settings.gitBinaryPath);

  useEscapeKey(open, onClose);

  useEffect(() => {
    if (open) {
      setTheme(settings.theme);
      setAvatarsOnline(settings.avatarsOnlineEnabled);
      setGitBin(settings.gitBinaryPath);
    }
  }, [open, settings]);

  if (!open) return null;

  const handleSave = async () => {
    const next = { theme, avatarsOnlineEnabled: avatarsOnline, gitBinaryPath: gitBin.trim() };
    try {
      await api.saveSettings(next);
      useAppStore.setState({ settings: next });
      applyTheme(theme);
      const gitStatus = await api.checkGitAvailable();
      useAppStore.setState({ gitStatus });
      setToast("Settings saved");
      onClose();
    } catch (err) {
      setToast(String(err));
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Settings</h2>
          <button onClick={onClose} aria-label="Close" className="p-1 rounded hover:bg-[var(--bg-elevated)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block mb-1 text-[var(--text-muted)]">Theme</label>
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as "dark" | "light")}
              className="w-full px-3 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)]"
            >
              <option value="dark">GitHub Dark</option>
              <option value="light">GitHub Light</option>
            </select>
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={avatarsOnline}
              onChange={(e) => setAvatarsOnline(e.target.checked)}
              className="accent-[#1f6feb]"
            />
            <span>Enable online Gravatar / GitHub avatar lookup (off = 100% offline)</span>
          </label>

          <div>
            <label className="block mb-1 text-[var(--text-muted)]">Custom git binary path (leave empty for PATH)</label>
            <input
              value={gitBin}
              onChange={(e) => setGitBin(e.target.value)}
              placeholder="git"
              className="w-full px-3 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)] font-mono"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="px-3 py-1.5 rounded border border-[var(--border-default)]">
            Cancel
          </button>
          <button onClick={() => void handleSave()} className="px-3 py-1.5 rounded bg-[#238636] text-white font-medium">
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

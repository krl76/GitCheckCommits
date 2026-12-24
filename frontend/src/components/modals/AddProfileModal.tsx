import { useEffect, useRef, useState } from "react";
import { ExternalLink, X } from "lucide-react";
import { GitHubIcon } from "../common/GitHubIcon";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { getPatCreationUrl, openExternalUrl } from "../../utils/openExternal";
import { DeviceFlowCard } from "../profiles/DeviceFlowCard";
import { Modal } from "./Modal";

interface AddProfileModalProps {
  open: boolean;
  onClose: () => void;
}

export function AddProfileModal({ open, onClose }: AddProfileModalProps) {
  const t = useT();
  const deviceFlow = useAppStore((s) => s.deviceFlow);
  const deviceFlowBusy = useAppStore((s) => s.deviceFlowBusy);
  const deviceFlowError = useAppStore((s) => s.deviceFlowError);
  const startGitHubDeviceFlow = useAppStore((s) => s.startGitHubDeviceFlow);
  const startGitLabDeviceFlow = useAppStore((s) => s.startGitLabDeviceFlow);
  const addGitHubProfile = useAppStore((s) => s.addGitHubProfile);
  const addGitLabProfile = useAppStore((s) => s.addGitLabProfile);

  const [provider, setProvider] = useState<"github" | "gitlab">("github");
  const [login, setLogin] = useState("");
  const [token, setToken] = useState("");
  const [isSelf, setIsSelf] = useState(false);
  const [saving, setSaving] = useState(false);
  const wasBusyRef = useRef(false);

  useEffect(() => {
    if (wasBusyRef.current && !deviceFlowBusy && !deviceFlowError && open) {
      onClose();
    }
    wasBusyRef.current = deviceFlowBusy;
  }, [deviceFlowBusy, deviceFlowError, open, onClose]);

  useEffect(() => {
    if (open) {
      setProvider("github");
      setLogin("");
      setToken("");
      setIsSelf(false);
    }
  }, [open]);

  if (!open) return null;

  const isGitLab = provider === "gitlab";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = login.trim();
    if (!trimmed) return;
    setSaving(true);
    try {
      const created = isGitLab
        ? await addGitLabProfile(trimmed, token.trim(), isSelf)
        : await addGitHubProfile(trimmed, token.trim(), isSelf);
      if (created) {
        setLogin("");
        setToken("");
        setIsSelf(false);
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t("addProfileTitle")} panelClassName="max-w-md">
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold">
            {isGitLab ? t("addGitLabProfileTitle") : t("addProfileTitle")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="min-h-7 px-2 text-xs rounded-md hover:bg-[var(--bg-elevated)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Provider"
          className="grid grid-cols-2 p-0.5 rounded-md bg-[var(--bg-canvas)] border border-[var(--border-default)] text-xs font-medium"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!isGitLab}
            onClick={() => setProvider("github")}
            className={`min-h-7 px-2 text-xs rounded-md transition-colors cursor-pointer ${
              !isGitLab
                ?"bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm"
                :"text-[var(--text-muted)] hover:text-[var(--text-primary)] min-w-7 min-h-7 inline-flex items-center justify-center"
            }`}
          >
            GitHub
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isGitLab}
            onClick={() => setProvider("gitlab")}
            className={`min-h-7 px-2 text-xs rounded-md transition-colors cursor-pointer ${
              isGitLab
                ?"bg-[var(--provider-gitlab)]/20 text-[var(--provider-gitlab)] shadow-sm"
                :"text-[var(--text-muted)] hover:text-[var(--text-primary)] min-w-7 min-h-7 inline-flex items-center justify-center"
            }`}
          >
            GitLab
          </button>
        </div>

        {deviceFlow ? (
          <DeviceFlowCard />
        ) : (
          <div className="space-y-4">
            {isGitLab ? (
              <button
                type="button"
                disabled={deviceFlowBusy}
                onClick={() => void startGitLabDeviceFlow()}
                className="min-h-8 px-3 text-xs rounded-md w-full flex items-center justify-center gap-2 font-medium bg-[var(--accent-solid)] hover:bg-[var(--accent-solid-hover)] text-[var(--accent-fg)] disabled:opacity-50 cursor-pointer"
              >
                <span>{t("signInWithGitLab")}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={deviceFlowBusy}
                onClick={() => void startGitHubDeviceFlow()}
                className="min-h-8 px-3 text-xs rounded-md w-full flex items-center justify-center gap-2 font-medium bg-[var(--accent-solid)] text-[var(--accent-fg)] hover:bg-[var(--accent-solid-hover)] disabled:opacity-50 cursor-pointer"
              >
                <GitHubIcon className="w-4 h-4 shrink-0" />
                <span>{t("signInWithGitHub")}</span>
              </button>
            )}

            <div className="flex items-center gap-3 text-2xs text-[var(--text-muted)]">
              <div className="h-px flex-1 bg-[var(--border-default)]" />
              <span>{t("orAddManually")}</span>
              <div className="h-px flex-1 bg-[var(--border-default)]" />
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 text-xs">
              <div>
                <label htmlFor="add-profile-login" className="block mb-1 text-[var(--text-muted)]">
                  {isGitLab ? t("gitlabUsernamePlaceholder") : t("usernameOrUrlPlaceholder")}
                </label>
                <input
                  id="add-profile-login"
                  type="text"
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  placeholder={isGitLab ? t("gitlabUsernamePlaceholder") : t("usernameOrUrlPlaceholder")}
                  autoFocus
                  className="min-h-8 px-3 text-xs rounded-md w-full bg-[var(--bg-canvas)] border border-[var(--border-control)] text-[var(--text-primary)]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="add-profile-pat" className="text-[var(--text-muted)]">
                    {isGitLab ? t("gitlabPatPlaceholder") : t("patOptionalPlaceholder")}
                  </label>
                  <button
                    type="button"
                    onClick={() => openExternalUrl(getPatCreationUrl(provider, login))}
                    className="min-h-7 px-2 text-xs rounded-md inline-flex items-center gap-1 text-[var(--accent)] hover:underline shrink-0 cursor-pointer"
                  >
                    <span>{t("getTokenLink")}</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
                <input
                  id="add-profile-pat"
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder={isGitLab ? t("gitlabPatPlaceholder") : t("patOptionalPlaceholder")}
                  className="min-h-8 px-3 text-xs rounded-md w-full bg-[var(--bg-canvas)] border border-[var(--border-control)] text-[var(--text-primary)]"
                />
              </div>

              <label className="flex items-center gap-2 text-[var(--text-muted)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isSelf}
                  onChange={(e) => setIsSelf(e.target.checked)}
                  className="accent-[var(--accent-solid)] rounded"
                />
                <span>{t("myProfile")}</span>
              </label>

              {deviceFlowError && <div className="text-[var(--stat-del)]">{deviceFlowError}</div>}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-8 px-3 text-xs rounded-md border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] cursor-pointer"
                >
                  {t("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={!login.trim() || saving}
                  className="min-h-8 px-3 text-xs rounded-md bg-[var(--accent-solid)] text-[var(--accent-fg)] font-medium hover:bg-[var(--accent-solid-hover)] disabled:opacity-50 cursor-pointer"
                >
                  {t("addBtn")}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </Modal>
  );
}

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight, Loader2, Lock, Search, X } from "lucide-react";
import { InlineError } from "../common/InlineError";
import { api } from "../../api/client";
import type { CloneMode, GitHubProfileDetail, GitHubProfileRepo, RemoteRepoPreview } from "../../api/types";
import { useAppStore } from "../../store/useAppStore";
import { useT } from "../../i18n";
import { RepoOwnerIcon } from "../common/AuthorAvatar";
import { Modal } from "./Modal";

function looksLikeRemoteURL(raw: string): boolean {
  const s = raw.trim();
  if (s.includes("://")) {
    const afterScheme = s.slice(s.indexOf("://") + 3);
    const parts = afterScheme.split("/").filter(Boolean);
    return parts.length >= 2;
  }
  if (s.includes(":")) {
    const colon = s.indexOf(":");
    const afterColon = s.slice(colon + 1).replace(/^\/+/, "");
    return colon > 0 && afterColon.length > 0 && !s.slice(0, colon).includes("/");
  }
  return false;
}

export function AddRemoteModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const settings = useAppStore((s) => s.settings);
  const profiles = useAppStore((s) => s.profiles ?? []);
  const profileDetails = useAppStore((s) => s.profileDetails ?? {});
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [token, setToken] = useState("");
  const [cloneMode, setCloneMode] = useState<CloneMode>("full");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [pickedProfileId, setPickedProfileId] = useState<number | null>(null);
  const [pickedRepoUrl, setPickedRepoUrl] = useState("");
  const [loadedDetails, setLoadedDetails] = useState<Record<number, GitHubProfileDetail>>({});
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const fetchingProfileIdsRef = useRef<Set<number>>(new Set());

  const [checking, setChecking] = useState(false);
  const [preview, setPreview] = useState<RemoteRepoPreview | null>(null);
  const [previewKey, setPreviewKey] = useState("");
  const probeSeqRef = useRef(0);

  const currentKey = `${url.trim()}\n${token.trim()}`;

  useEffect(() => {
    if (open) {
      setError("");
    } else {
      probeSeqRef.current++;
      setChecking(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !pickerOpen || profiles.length === 0) return;
    if (typeof api.getGitHubProfileDetail !== "function") return;
    const missing = profiles.filter(
      (p) => !profileDetails[p.id] && !loadedDetails[p.id] && !fetchingProfileIdsRef.current.has(p.id)
    );
    if (missing.length === 0) return;

    let cancelled = false;
    setLoadingProfiles(true);
    for (const p of missing) {
      fetchingProfileIdsRef.current.add(p.id);
    }

    void Promise.all(
      missing.map((p) =>
        api
          .getGitHubProfileDetail(p.id)
          .then((detail) => ({ id: p.id, detail }))
          .catch(() => null)
          .finally(() => {
            fetchingProfileIdsRef.current.delete(p.id);
          })
      )
    )
      .then((results) => {
        if (cancelled) return;
        const patch: Record<number, GitHubProfileDetail> = {};
        for (const res of results) {
          if (res?.detail) patch[res.id] = res.detail;
        }
        if (Object.keys(patch).length > 0) {
          setLoadedDetails((prev) => ({ ...prev, ...patch }));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingProfiles(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, pickerOpen, profiles, profileDetails, loadedDetails]);

  const pickerRepos = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const seen = new Set<string>();
    const items: Array<{ profileId: number; login: string; provider: string; repo: GitHubProfileRepo }> = [];
    for (const p of profiles) {
      const detail = profileDetails[p.id] ?? loadedDetails[p.id];
      for (const repo of detail?.repos ?? []) {
        const key = `${p.id}:${repo.cloneUrl}`;
        if (!repo.cloneUrl || seen.has(key)) continue;
        seen.add(key);
        if (q) {
          const hay = `${repo.fullName} ${repo.repoName} ${repo.language} ${repo.description} ${p.login}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        items.push({
          profileId: p.id,
          login: p.login,
          provider: p.provider === "gitlab" ? "GitLab" : "GitHub",
          repo,
        });
      }
    }
    return items.sort((a, b) => (b.repo.pushedAt ?? 0) - (a.repo.pushedAt ?? 0));
  }, [profiles, profileDetails, loadedDetails, pickerQuery]);

  const runProbe = async (targetUrl: string, targetToken: string): Promise<RemoteRepoPreview | null> => {
    const u = targetUrl.trim();
    const t = targetToken.trim();
    const key = `${u}\n${t}`;
    if (!u) return null;

    const seq = ++probeSeqRef.current;
    setChecking(true);
    try {
      const res = await api.probeRemoteRepo(u, t);
      if (seq === probeSeqRef.current) {
        setPreview(res);
        setPreviewKey(key);
        setChecking(false);
      }
      return res;
    } catch (err) {
      const fallback: RemoteRepoPreview = {
        reachable: false,
        sanitizedUrl: u,
        name: "",
        ownerName: "",
        ownerAvatarUrl: "",
        defaultBranch: "",
        branchCount: 0,
        error: String(err),
      };
      if (seq === probeSeqRef.current) {
        setPreview(fallback);
        setPreviewKey(key);
        setChecking(false);
      }
      return fallback;
    }
  };

  useEffect(() => {
    if (!open) return;
    const trimmedUrl = url.trim();
    const trimmedToken = token.trim();
    if (!looksLikeRemoteURL(trimmedUrl)) {
      probeSeqRef.current++;
      setChecking(false);
      setPreview(null);
      setPreviewKey("");
      return;
    }
    if (pickedProfileId != null && !trimmedToken && trimmedUrl === pickedRepoUrl) {
      probeSeqRef.current++;
      setChecking(false);
      return;
    }

    const key = `${trimmedUrl}\n${trimmedToken}`;
    if (key === previewKey) return;

    const timer = window.setTimeout(() => {
      void runProbe(trimmedUrl, trimmedToken);
    }, 450);

    return () => window.clearTimeout(timer);
  }, [open, url, token, previewKey, pickedProfileId, pickedRepoUrl]);

  if (!open) return null;

  const activePreview = previewKey === currentKey ? preview : null;
  const usingPickedProfile = pickedProfileId != null && !token.trim() && url.trim() === pickedRepoUrl;
  const pickedProfile = usingPickedProfile ? profiles.find((p) => p.id === pickedProfileId) : undefined;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      let added: Awaited<ReturnType<typeof api.addRemoteRepo>>;
      if (usingPickedProfile && pickedProfileId != null) {
        added = await api.trackGitHubProfileRepo(pickedProfileId, url.trim(), name.trim(), cloneMode);
      } else {
        let checked = activePreview;
        if (!checked || !checked.reachable) {
          checked = await runProbe(url, token);
        }
        if (!checked || !checked.reachable) {
          setError(checked?.error || t("repoUnreachableAccessDenied"));
          return;
        }
        added = await api.addRemoteRepo(url.trim(), name.trim(), token.trim(), cloneMode);
      }
      await useAppStore.getState().refreshRepos();
      useAppStore.getState().selectOnlyRepo(added.id);
      onClose();
      setUrl("");
      setName("");
      setToken("");
      setCloneMode("full");
      setPreview(null);
      setPreviewKey("");
      setPickedProfileId(null);
      setPickedRepoUrl("");
      setPickerOpen(false);
      setPickerQuery("");
      void api.syncRepo(added.id).catch((err) => useAppStore.getState().setToast(String(err)));
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t("addRemoteTitle")} panelClassName="max-w-md">
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold">{t("addRemoteTitle")}</h2>
          <button type="button" onClick={onClose} aria-label={t("close")} className="min-h-7 px-2 text-xs rounded-md hover:bg-[var(--bg-elevated)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3 text-xs">
          {profiles.length > 0 && (
            <div className="rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)]/70 overflow-hidden">
              <button
                type="button"
                aria-expanded={pickerOpen}
                onClick={() => setPickerOpen((v) => !v)}
                className="min-h-8 px-3 text-xs rounded-md w-full flex items-center justify-between gap-2 text-left hover:bg-[var(--bg-elevated)]/60 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)]">
                  {pickerOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  )}
                  {t("pickFromProfiles")}
                </span>
                <span className="text-2xs text-[var(--text-muted)]">
                  {profiles.length} {t(profiles.length === 1 ?"profileSingular" :"profilePlural")}
                </span>
              </button>
              {pickerOpen && (
                <div className="border-t border-[var(--border-default)] p-2 space-y-2">
                  <div className="relative">
                    <Search className="w-3 h-3 text-[var(--text-muted)] absolute left-2 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={pickerQuery}
                      onChange={(e) => setPickerQuery(e.target.value)}
                      placeholder={t("filterProfileReposPlaceholder")}
                      className="min-h-8 text-xs rounded-md w-full pl-6 pr-2 bg-[var(--bg-surface)] border border-[var(--border-control)]"
                    />
                  </div>
                  {loadingProfiles && pickerRepos.length === 0 ? (
                    <div className="py-3 flex items-center justify-center gap-1 text-2xs text-[var(--text-muted)]">
                      <Loader2 className="w-3 h-3 animate-spin" /> {t("loadingRepositories")}
                    </div>
                  ) : pickerRepos.length === 0 ? (
                    <div className="py-2 text-center text-2xs text-[var(--text-muted)]">
                      {t("noMatchingRepositories")}
                    </div>
                  ) : (
                    <div className="max-h-40 overflow-y-auto divide-y divide-[var(--border-default)]/50">
                      {pickerRepos.map(({ profileId, login, provider, repo }) => {
                        const isPicked = pickedProfileId === profileId && pickedRepoUrl === repo.cloneUrl;
                        return (
                          <button
                            key={`${profileId}:${repo.cloneUrl}`}
                            type="button"
                            onClick={() => {
                              setUrl(repo.cloneUrl);
                              setName(repo.repoName);
                              setPickedProfileId(profileId);
                              setPickedRepoUrl(repo.cloneUrl);
                              setError("");
                              setPickerOpen(false);
                            }}
                            className={`min-h-7 px-2 text-xs rounded-md w-full text-left flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                              isPicked
                                ?"bg-[var(--accent-solid)]/15 text-[var(--accent)]"
                                : "hover:bg-[var(--bg-elevated)]/70"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1">
                                {repo.isPrivate && (
                                  <Lock className="w-2.5 h-2.5 text-[var(--text-muted)] shrink-0" />
                                )}
                                <span className="font-medium truncate">{repo.fullName || repo.repoName}</span>
                              </div>
                              <div className="text-2xs text-[var(--text-muted)] truncate">
                                {provider} • @{login}
                                {repo.language ? ` • ${repo.language}` :""}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-[var(--text-muted)]">{t("repoUrlLabel")}</label>
              {url.trim() && (
                <button
                  type="button"
                  disabled={checking || busy}
                  onClick={() => void runProbe(url, token)}
                  className="min-h-7 px-2 text-xs rounded-md text-[var(--accent)] hover:underline disabled:opacity-50"
                >
                  {checking ? t("checkingAccess") : t("checkAccess")}
                </button>
              )}
            </div>
            <input
              required
              value={url}
              onChange={(e) => {
                const next = e.target.value;
                setUrl(next);
                if (pickedRepoUrl && next.trim() !== pickedRepoUrl) {
                  setPickedProfileId(null);
                  setPickedRepoUrl("");
                }
                setError("");
              }}
              placeholder={t("repoUrlPlaceholder")}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "add-remote-error" : undefined}
              className={`min-h-8 px-3 text-xs rounded-md w-full bg-[var(--bg-canvas)] border ${
                error ? "border-[var(--stat-del)]" : "border-[var(--border-default)]"
              }`}
            />
          </div>

          {usingPickedProfile && !checking && !activePreview && (
            <div className="rounded-md border border-[var(--accent-solid)]/50 bg-[var(--accent-solid)]/10 px-2 py-2 flex items-center gap-2 text-2xs text-[var(--accent)]">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                Selected from {pickedProfile?.provider ==="gitlab" ?"GitLab" :"GitHub"} (@{pickedProfile?.login}) — saved token will be reused if private.
              </span>
            </div>
          )}

          {(checking || activePreview) && (
            <div
              className={`rounded-md border p-2 flex items-center gap-3 ${
                checking
                  ?"border-[var(--border-default)] bg-[var(--bg-canvas)]"
                  : activePreview?.reachable
                    ? "border-[var(--accent-solid)]/60 bg-[var(--accent-solid)]/10"
                    : "border-[var(--stat-del)]/60 bg-[var(--stat-del)]/10"
              }`}
            >
              {checking ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)] shrink-0" />
                  <span className="text-[var(--text-muted)]">Checking repository and access...</span>
                </>
              ) : activePreview?.reachable ? (
                <>
                  <RepoOwnerIcon
                    ownerName={activePreview.ownerName}
                    ownerAvatarUrl={activePreview.ownerAvatarUrl}
                    onlineEnabled={settings.avatarsOnlineEnabled}
                    sizeClass="w-9 h-9"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-[var(--text-primary)] truncate">
                      {name.trim() || activePreview.name || activePreview.sanitizedUrl}
                    </div>
                    <div className="text-2xs text-[var(--text-muted)] truncate">
                      {activePreview.ownerName ? `${activePreview.ownerName}/${activePreview.name}` : activePreview.sanitizedUrl}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1 text-2xs text-[var(--stat-add)]">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Accessible
                        {activePreview.defaultBranch ? ` • ${activePreview.defaultBranch}` :""}
                        {activePreview.branchCount > 0
                          ? ` • ${activePreview.branchCount} ${activePreview.branchCount === 1 ? "branch" : "branches"}`
                          : " • empty repo"}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <AlertCircle className="w-4 h-4 text-[var(--stat-del)] shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-[var(--stat-del)]">Repository not found or access denied</div>
                    <div className="text-2xs text-[var(--text-muted)] break-words mt-0.5">
                      {activePreview?.error ||"Verify the URL or provide a Personal Access Token below."}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          <div>
            <label className="block mb-1 text-[var(--text-muted)]">{t("displayNameOptional")}</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={activePreview?.reachable && activePreview.name ? activePreview.name : t("autoDetectedFromUrl")}
              className="min-h-8 px-3 text-xs rounded-md w-full bg-[var(--bg-canvas)] border border-[var(--border-control)]"
            />
          </div>

          <div>
            <label className="block mb-1 text-[var(--text-muted)]">{t("patOptionalLabel")}</label>
            <input
              type="password"
              value={token}
              onChange={(e) => {
                setToken(e.target.value);
                setError("");
              }}
              placeholder={t("patPlaceholder")}
              className="min-h-8 px-3 text-xs rounded-md w-full bg-[var(--bg-canvas)] border border-[var(--border-control)]"
            />
          </div>

          <div>
            <label className="block mb-1 text-[var(--text-muted)]">{t("syncModeLabel")}</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCloneMode("full")}
                className={`min-h-7 px-2 text-xs rounded-md text-left border transition-colors ${
                  cloneMode ==="full"
                    ?"border-[var(--accent-solid)] bg-[var(--accent-solid)]/15"
                    : "border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]/60"
                }`}
              >
                <div className="font-semibold text-[var(--text-primary)]">{t("fullAnalyticsTitle")}</div>
                <div className="text-2xs text-[var(--text-muted)] mt-0.5 leading-snug">
                  {t("fullAnalyticsDesc")}
                </div>
              </button>
              <button
                type="button"
                onClick={() => setCloneMode("commits_only")}
                className={`min-h-7 px-2 text-xs rounded-md text-left border transition-colors ${
                  cloneMode ==="commits_only"
                    ?"border-[var(--accent-solid)] bg-[var(--accent-solid)]/15"
                    : "border-[var(--border-default)] bg-[var(--bg-canvas)] hover:bg-[var(--bg-elevated)]/60"
                }`}
              >
                <div className="font-semibold text-[var(--text-primary)]">{t("commitsOnlyTitle")}</div>
                <div className="text-2xs text-[var(--text-muted)] mt-0.5 leading-snug">
                  {t("commitsOnlyDesc")}
                </div>
              </button>
            </div>
          </div>

          {error && <InlineError id="add-remote-error">{error}</InlineError>}
        </div>

        <div className="flex justify-end gap-2 text-xs">
          <button type="button" onClick={onClose} className="min-h-8 px-3 text-xs rounded-md border border-[var(--border-default)]">
            {t("cancel")}
          </button>
          <button type="submit" disabled={busy} className="min-h-8 px-3 text-xs rounded-md bg-[var(--accent-solid)] text-[var(--accent-fg)] font-medium disabled:opacity-50">
            {busy ? t("adding") : cloneMode ==="commits_only" ? t("addAndIndexCommits") : t("cloneAndIndex")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

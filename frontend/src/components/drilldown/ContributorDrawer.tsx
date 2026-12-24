import { useEffect, useState } from "react";
import { X, ChevronDown, ChevronRight, Search } from "lucide-react";
import { InlineError } from "../common/InlineError";
import { api } from "../../api/client";
import type { ContributorDetailResponse } from "../../api/types";
import { useShallow } from "zustand/react/shallow";
import { buildAnalyticsQuery, isCommitsOnlySelection, useAppStore } from "../../store/useAppStore";
import { usePlural, useT } from "../../i18n";
import { formatCount, formatShortDate } from "../../utils/format";
import { AuthorAvatar } from "../common/AuthorAvatar";
import { LanguageChart } from "../charts/LanguageChart";
import * as Dialog from "@radix-ui/react-dialog";

const DRAWER_TABS = ["commits", "files", "languages"] as const;

export function ContributorDrawer() {
  const t = useT();
  const plural = usePlural();
  const { activeAuthorKey, setActiveAuthorKey, buildQuery, avatarsOnlineEnabled, repos, selectedRepoIds, setToast } =
    useAppStore(
      useShallow((s) => ({
        activeAuthorKey: s.activeAuthorKey,
        setActiveAuthorKey: s.setActiveAuthorKey,
        buildQuery: s.buildQuery,
        avatarsOnlineEnabled: s.settings.avatarsOnlineEnabled,
        repos: s.repos,
        selectedRepoIds: s.selectedRepoIds,
        setToast: s.setToast,
      }))
    );
  // Primitive selector: the drawer no longer re-renders (or re-fetches) when
  // unrelated parts of the store change.
  const queryKey = useAppStore((s) => JSON.stringify(buildAnalyticsQuery(s)));
  const excludeMerges = useAppStore((s) => s.excludeMerges);
  const commitsOnly = isCommitsOnlySelection(repos ?? [], selectedRepoIds ?? []);
  const [tab, setTab] = useState<"commits" | "files" | "languages">("commits");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState<{ authorKey: string | null; text: string }>({
    authorKey: null,
    text: "",
  });
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [detail, setDetail] = useState<ContributorDetailResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTab("commits");
    setSearch("");
    setDebouncedSearch({ authorKey: activeAuthorKey, text: "" });
    setExpanded({});
    setDetail(null);
    setError(null);
  }, [activeAuthorKey]);

  useEffect(() => {
    if (!activeAuthorKey) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch({ authorKey: activeAuthorKey, text: search });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [activeAuthorKey, search]);

  const effectiveSearch = debouncedSearch.authorKey === activeAuthorKey ? debouncedSearch.text : "";

  useEffect(() => {
    if (!activeAuthorKey) {
      setDetail(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .getContributorDetail({ ...buildQuery(), authorKey: activeAuthorKey, searchText: effectiveSearch })
      .then((res) => {
        if (!cancelled) {
          setDetail(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          const msg = String(err);
          setError(msg);
          setLoading(false);
          setToast(msg);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [activeAuthorKey, effectiveSearch, queryKey, buildQuery, setToast]);

  if (!activeAuthorKey) return null;

  return (
    <Dialog.Root open onOpenChange={(next) => { if (!next) setActiveAuthorKey(null); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50" />
        {/*
          A drawer is a dialog: it needs a dialog role, a focus trap, Escape and
          focus returned to the trigger. Radix provides all four.
        */}
        <Dialog.Content
          aria-modal="true"
          className="drawer-panel fixed inset-y-0 right-0 z-40 w-full max-w-2xl h-full bg-[var(--bg-canvas)] border-l border-[var(--border-default)] flex flex-col shadow-2xl overscroll-contain">
          <div className="p-4 border-b border-[var(--border-default)] flex items-start justify-between gap-3">
            {detail ? (
              <div className="flex items-center gap-3">
                <AuthorAvatar
                  displayName={detail.summary.displayName}
                  avatarColor={detail.summary.avatarColor}
                  candidates={detail.summary.avatarCandidates}
                  onlineEnabled={avatarsOnlineEnabled}
                  sizeClass="w-10 h-10"
                  textSizeClass="text-xs"
                />
                <div>
                  <Dialog.Title asChild>
                  <h2 className="text-xs font-semibold">{detail.summary.displayName}</h2>
                </Dialog.Title>
                  <div className="text-xs text-[var(--text-muted)]">{detail.summary.primaryEmail}</div>
                  <div className="text-xs flex gap-3 mt-1">
                    <span>{plural("commitsCountPlural", detail.summary.commits)}</span>
                    {!commitsOnly && (
                      <>
                        <span className="text-[var(--stat-add)]">{formatCount(detail.summary.additions)} ++</span>
                        <span className="text-[var(--stat-del)]">{formatCount(detail.summary.deletions)} --</span>
                      </>
                    )}
                  </div>
                  {detail.summary.repoBreakdown.length > 1 && (
                    <div className="flex flex-wrap gap-1 mt-2">
                      {detail.summary.repoBreakdown.map((rb) => (
                        <span
                          key={rb.repoId}
                          className="text-2xs px-1 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-muted)]"
                        >
                          {rb.repoName}: {rb.commits} {t("commitsLower")}
                          {!commitsOnly ? ` (+${formatCount(rb.additions)} / -${formatCount(rb.deletions)})` : ""}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : error ? (
              <div className="text-xs text-[var(--stat-del)]">{t("failedToLoadContributor")}</div>
            ) : (
              <Dialog.Title className="text-xs text-[var(--text-muted)]">{t("loadingContributor")}</Dialog.Title>
            )}
            <button
              onClick={() => setActiveAuthorKey(null)}
              aria-label={t("close")}
              className="min-h-7 px-2 text-xs rounded-md hover:bg-[var(--bg-elevated)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/*
            Tabs are a real tablist: arrow keys move between them, the selected
            one is the only stop in the tab order, and the panel is labelled by
            its tab. Without this the three buttons were just buttons.
          */}
          <div
            role="tablist"
            aria-label={detail ? detail.summary.displayName : undefined}
            className="px-4 border-b border-[var(--border-default)] flex gap-4 text-xs"
            onKeyDown={(e) => {
              const idx = DRAWER_TABS.indexOf(tab);
              let next = -1;
              if (e.key === "ArrowRight") next = (idx + 1) % DRAWER_TABS.length;
              else if (e.key === "ArrowLeft") next = (idx - 1 + DRAWER_TABS.length) % DRAWER_TABS.length;
              else if (e.key === "Home") next = 0;
              else if (e.key === "End") next = DRAWER_TABS.length - 1;
              if (next < 0) return;
              e.preventDefault();
              setTab(DRAWER_TABS[next]);
              e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
            }}
          >
            {DRAWER_TABS.map((tabKey) => (
              <button
                key={tabKey}
                type="button"
                role="tab"
                id={`drawer-tab-${tabKey}`}
                aria-selected={tab === tabKey}
                aria-controls={`drawer-panel-${tabKey}`}
                tabIndex={tab === tabKey ? 0 : -1}
                onClick={() => setTab(tabKey)}
                className={`min-h-8 px-3 text-xs rounded-md border-b-2 font-medium ${
                  tab === tabKey ?"border-[var(--accent-solid)] text-[var(--text-primary)]" :"border-transparent text-[var(--text-muted)]"
                }`}
              >
                {tabKey === "commits" ? t("tabCommits") : tabKey === "files" ? t("tabFiles") : t("tabLanguages")}
              </button>
            ))}
          </div>

          <div
            role="tabpanel"
            id={`drawer-panel-${tab}`}
            aria-labelledby={`drawer-tab-${tab}`}
            tabIndex={-1}
            className="flex-1 overflow-y-auto p-4 space-y-4"
          >
            {tab ==="commits" && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2 top-2 text-[var(--text-muted)]" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t("searchCommitPlaceholder")}
                  className="min-h-8 text-xs rounded-md w-full pl-8 pr-3 bg-[var(--bg-surface)] border border-[var(--border-control)]"
                />
              </div>
            )}

            {loading && <div className="text-xs text-[var(--text-muted)]">{t("loading")}</div>}

            {!loading && error && <InlineError className="p-3 rounded-md border border-[var(--stat-del)]/60 bg-[var(--stat-del)]/10 text-xs">{error}</InlineError>}

            {!loading && detail && tab === "commits" && (
              <div className="divide-y divide-[var(--border-default)] border border-[var(--border-default)] rounded-md">
                {detail.commits.map((c) => {
                    const key = `${c.repoId}:${c.sha}`;
                    /* ids cannot contain ":", and the sha is hex so this stays unique */
                    const domKey = `commit-${c.repoId}-${c.sha}`;
                    const isOpen = !!expanded[key];
                    return (
                      <div key={key} className="p-2 text-xs cv-row">
                        {/*
                          The disclosure is a button, not a div with onClick: it
                          is reachable with Tab, announced as collapsed/expanded
                          and opens with Enter or Space.
                        */}
                        <button
                          type="button"
                          id={`${domKey}-toggle`}
                          onClick={() => setExpanded((e) => ({ ...e, [key]: !e[key] }))}
                          aria-expanded={isOpen}
                          aria-controls={`${domKey}-files`}
                          className="min-h-7 px-2 text-xs rounded-md w-full text-left flex items-start justify-between gap-2 cursor-pointer"
                        >
                          <span className="flex items-start gap-1 min-w-0">
                            {isOpen ? <ChevronDown className="w-3.5 h-3.5 mt-0.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 mt-0.5 shrink-0" />}
                            <span className="min-w-0">
                              <span className="block font-medium break-words">{c.subject}</span>
                              <span className="text-2xs text-[var(--text-muted)] mt-0.5 flex flex-wrap gap-2">
                                <span className="font-mono">{c.shortSha}</span>
                                <span>{c.repoName}</span>
                                <span>{formatShortDate(c.authoredAt)}</span>
                              </span>
                            </span>
                          </span>
                          {!commitsOnly && (
                            c.isMerge && !excludeMerges ? (
                              <span
                                title={t("mergeStatsHint")}
                                className="shrink-0 px-1 py-0.5 rounded border border-[var(--border-default)] bg-[var(--bg-surface)] text-2xs text-[var(--text-muted)]"
                              >
                                {t("merge")}
                              </span>
                            ) : (
                              <span className="flex gap-2 shrink-0 font-mono">
                                <span className="text-[var(--stat-add)]">+{c.additions}</span>
                                <span className="text-[var(--stat-del)]">-{c.deletions}</span>
                              </span>
                            )
                          )}
                        </button>

                        {isOpen && (
                          <div
                            id={`${domKey}-files`}
                            role="region"
                            aria-labelledby={`${domKey}-toggle`}
                            className="mt-2 ml-5 space-y-1 border-t border-[var(--border-default)] pt-2"
                          >
                            {c.files.length === 0 ? (
                              <div className="text-2xs text-[var(--text-muted)]">
                                {commitsOnly ? t("filesNotDownloadedCommitsOnly") : c.isMerge ? t("mergeStatsHint") : t("noFileChangesRecorded")}
                              </div>
                            ) : (
                              c.files.map((f, idx) => (
                                <div key={idx} className={`flex justify-between gap-2 text-2xs ${f.isNoisy ?"opacity-50 line-through" :""}`}>
                                  <span className="font-mono truncate">{f.filePath}</span>
                                  <span className="shrink-0 font-mono">
                                    {f.isBinary ? (
                                      <span className="text-[var(--text-muted)]">{t("binary")}</span>
                                    ) : (
                                      <>
                                        <span className="text-[var(--stat-add)] mr-1">+{f.additions}</span>
                                        <span className="text-[var(--stat-del)]">-{f.deletions}</span>
                                      </>
                                    )}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}

            {!loading && detail && tab === "files" && (
              commitsOnly ? (
                <div className="p-4 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--text-muted)]">
                  {t("contributorFilesUnavailable")}
                </div>
              ) : (
                <div className="space-y-5 text-xs">
                <div>
                  <h3 className="font-semibold mb-2">{t("topDirectories")}</h3>
                  <div className="space-y-1">
                    {detail.topDirectories.map((d) => (
                      <div key={d.path} className="flex items-center justify-between px-2 py-1 rounded bg-[var(--bg-surface)] border border-[var(--border-default)]">
                        <span className="font-mono truncate">{d.path}</span>
                        <div className="flex gap-3 shrink-0">
                          <span className="text-[var(--text-muted)]">{d.commits} {t("commitsLower")}</span>
                          <span className="text-[var(--stat-add)]">+{formatCount(d.additions)}</span>
                          <span className="text-[var(--stat-del)]">-{formatCount(d.deletions)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="font-semibold mb-2">{t("topFiles")}</h3>
                  <div className="space-y-1">
                    {detail.topFiles.map((f) => (
                      <div key={f.path} className="flex items-center justify-between px-2 py-1 rounded border border-[var(--border-default)]">
                        <span className="font-mono truncate">{f.path}</span>
                        <div className="flex gap-3 shrink-0">
                          <span className="text-[var(--text-muted)]">{f.commits}x</span>
                          <span className="text-[var(--stat-add)]">+{formatCount(f.additions)}</span>
                          <span className="text-[var(--stat-del)]">-{formatCount(f.deletions)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              )
            )}

            {!loading && detail && tab === "languages" && (
              commitsOnly ? (
                <div className="p-4 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] text-xs text-[var(--text-muted)]">
                  {t("contributorLanguagesUnavailable")}
                </div>
              ) : (
                <div className="space-y-4 text-xs">
                <LanguageChart langs={detail.languages} />
                <div className="divide-y divide-[var(--border-default)] border border-[var(--border-default)] rounded-md">
                  {detail.languages.map((l) => (
                    <div key={l.extension} className="px-3 py-2 flex items-center justify-between">
                      <div>
                        <span className="font-medium">{l.language}</span>{" "}
                        <span className="text-[var(--text-muted)] font-mono">({l.extension})</span>
                      </div>
                      <div className="flex gap-3">
                        <span className="font-semibold">{l.percentage}%</span>
                        <span className="text-[var(--stat-add)]">+{formatCount(l.additions)}</span>
                        <span className="text-[var(--stat-del)]">-{formatCount(l.deletions)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              )
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

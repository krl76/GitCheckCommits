import { useEffect, useRef, useState } from "react";
import { Check, MoreHorizontal } from "lucide-react";
import type { ContributorSummary, MetricType, TimeBucket } from "../../api/types";
import { api } from "../../api/client";
import { usePlural, useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { captureElementToPng, formatExportError } from "../../utils/exportPng";
import { formatCount } from "../../utils/format";
import { useTransientFlag } from "../../utils/useTransientFlag";
import { AuthorAvatar } from "../common/AuthorAvatar";
import { ContributorMiniChart } from "../charts/ContributorMiniChart";

interface Props {
  contributor: ContributorSummary;
  buckets: TimeBucket[];
  sharedMaxY: number;
  metric: MetricType;
  avatarsOnline: boolean;
  multiRepo: boolean;
  commitsOnly?: boolean;
  onSelect: () => void;
  onMergeAlias: () => void;
}

export function ContributorCard({
  contributor,
  buckets,
  sharedMaxY,
  metric,
  avatarsOnline,
  multiRepo,
  commitsOnly = false,
  onSelect,
  onMergeAlias,
}: Props) {
  const t = useT();
  const plural = usePlural();
  const language = useAppStore((s) => s.settings.language);
  const cardRef = useRef<HTMLElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [justSaved, markSaved] = useTransientFlag(900);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const handleSaveCardPNG = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setMenuOpen(false);
    if (!cardRef.current) return;
    setSaving(true);
    try {
      const dataUrl = await captureElementToPng(cardRef.current);
      await api.savePNGFile(`${contributor.displayName.replace(/\s+/g, "_")}.png`, dataUrl);
      markSaved();
    } catch (err) {
      useAppStore.getState().setToast(formatExportError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <article
      ref={cardRef}
      className="relative rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[var(--accent)] transition-colors p-4"
    >
      {/*
        The whole card is the click target, but the interactive element is a real
        button stretched over it: <article onClick> is unreachable by keyboard.
        Inner controls sit above the button with z-10.
      */}
      <button
        type="button"
        onClick={onSelect}
        aria-label={t("openContributorDetails").replace("{name}", contributor.displayName)}
        className="min-h-7 px-2 text-xs rounded-md absolute inset-0 z-0 cursor-pointer"
      />
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex items-center gap-3 min-w-0">
          <AuthorAvatar
            displayName={contributor.displayName}
            avatarColor={contributor.avatarColor}
            candidates={contributor.avatarCandidates}
            onlineEnabled={avatarsOnline}
          />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[var(--accent)] truncate">{contributor.displayName}</div>
            <div className="text-xs flex flex-wrap items-center gap-2 mt-0.5">
              <span className="text-[var(--text-muted)]">{plural("commitsCountPlural", contributor.commits)}</span>
              {!commitsOnly && (
                <>
                  <span className="text-[var(--stat-add)] font-medium">{formatCount(contributor.additions)} ++</span>
                  <span className="text-[var(--stat-del)] font-medium">{formatCount(contributor.deletions)} --</span>
                </>
              )}
            </div>
          </div>
        </div>

        <div ref={menuContainerRef} className="relative z-10 flex items-center gap-1 shrink-0">
          <span className="text-xs font-medium text-[var(--text-muted)]">
            #{contributor.rank}
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((o) => !o);
            }}
            title={t("cardActions")}
            aria-busy={saving || undefined}
            className="min-h-7 min-w-7 p-0 text-xs rounded-md inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"
          >
            {justSaved ? (
              <Check className="w-4 h-4 text-[var(--stat-add)]" aria-hidden="true" />
            ) : (
              <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          {menuOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute right-0 top-7 z-20 w-40 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-lg py-1 text-xs"
            >
              <button
                onClick={() => {
                  setMenuOpen(false);
                  onSelect();
                }}
                className="min-h-8 px-3 text-xs rounded-md w-full text-left hover:bg-[var(--bg-elevated)]"
              >
                {t("viewDetails")}
              </button>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  onMergeAlias();
                }}
                className="min-h-8 px-3 text-xs rounded-md w-full text-left hover:bg-[var(--bg-elevated)]"
              >
                {t("mergeAlias")}
              </button>
              <button onClick={handleSaveCardPNG} className="min-h-8 px-3 text-xs rounded-md w-full text-left hover:bg-[var(--bg-elevated)]">
                {t("exportCardPng")}
              </button>
            </div>
          )}
        </div>
      </div>

      {multiRepo && contributor.repoBreakdown.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {contributor.repoBreakdown.map((rb) => (
            <span
              key={rb.repoId}
              className="text-2xs px-1 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-muted)]"
            >
              {rb.repoName}: {rb.commits}
            </span>
          ))}
        </div>
      )}

      <ContributorMiniChart
        buckets={buckets}
        series={contributor.series}
        sharedMaxY={sharedMaxY}
        metric={metric}
        language={language}
      />
    </article>
  );
}

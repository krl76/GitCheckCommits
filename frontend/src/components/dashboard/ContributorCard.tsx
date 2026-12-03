import { useEffect, useRef, useState } from "react";
import { toPng } from "html-to-image";
import { MoreHorizontal } from "lucide-react";
import type { ContributorSummary, MetricType, TimeBucket } from "../../api/types";
import { api } from "../../api/client";
import { useAppStore } from "../../store/useAppStore";
import { formatCount, getInitials } from "../../utils/format";
import { ContributorMiniChart } from "../charts/ContributorMiniChart";

interface Props {
  contributor: ContributorSummary;
  buckets: TimeBucket[];
  sharedMaxY: number;
  metric: MetricType;
  isDark: boolean;
  avatarsOnline: boolean;
  multiRepo: boolean;
  onSelect: () => void;
  onMergeAlias: () => void;
}

function githubAvatarURL(email: string): string | null {
  const m = email.match(/^(?:\d+\+)?([^@]+)@users\.noreply\.github\.com$/i);
  return m ? `https://github.com/${encodeURIComponent(m[1])}.png?size=72` : null;
}

export function ContributorCard({
  contributor,
  buckets,
  sharedMaxY,
  metric,
  isDark,
  avatarsOnline,
  multiRepo,
  onSelect,
  onMergeAlias,
}: Props) {
  const cardRef = useRef<HTMLElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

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

  const avatarUrl = avatarsOnline && !imgFailed ? githubAvatarURL(contributor.primaryEmail) : null;

  const handleSaveCardPNG = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setMenuOpen(false);
    if (!cardRef.current) return;
    try {
      const dataUrl = await toPng(cardRef.current, { backgroundColor: isDark ? "#0d1117" : "#ffffff" });
      await api.savePNGFile(`${contributor.displayName.replace(/\s+/g, "_")}.png`, dataUrl);
    } catch (err) {
      useAppStore.getState().setToast(String(err));
    }
  };

  return (
    <article
      ref={cardRef}
      onClick={onSelect}
      className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-canvas)] hover:border-[#58a6ff]/70 transition-colors p-4 cursor-pointer"
    >
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="flex items-center gap-3 min-w-0">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt={contributor.displayName}
              onError={() => setImgFailed(true)}
              className="w-9 h-9 rounded-full object-cover shrink-0 border border-[var(--border-default)]"
            />
          ) : (
            <div
              style={{ backgroundColor: contributor.avatarColor }}
              className="w-9 h-9 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
            >
              {getInitials(contributor.displayName)}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-sm font-semibold text-[#58a6ff] truncate">{contributor.displayName}</div>
            <div className="text-xs flex flex-wrap items-center gap-2 mt-0.5">
              <span className="text-[var(--text-muted)]">{formatCount(contributor.commits)} commits</span>
              <span className="text-[var(--stat-add)] font-medium">{formatCount(contributor.additions)} ++</span>
              <span className="text-[var(--stat-del)] font-medium">{formatCount(contributor.deletions)} --</span>
            </div>
          </div>
        </div>

        <div ref={menuContainerRef} className="relative flex items-center gap-1.5 shrink-0">
          <span className="text-xs font-medium px-2 py-0.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-muted)]">
            #{contributor.rank}
          </span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((o) => !o);
            }}
            title="Card actions"
            className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"
          >
            <MoreHorizontal className="w-4 h-4" />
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
                className="w-full text-left px-3 py-1.5 hover:bg-[var(--bg-elevated)]"
              >
                View details
              </button>
              <button
                onClick={() => {
                  setMenuOpen(false);
                  onMergeAlias();
                }}
                className="w-full text-left px-3 py-1.5 hover:bg-[var(--bg-elevated)]"
              >
                Merge alias
              </button>
              <button onClick={handleSaveCardPNG} className="w-full text-left px-3 py-1.5 hover:bg-[var(--bg-elevated)]">
                Export card PNG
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
              className="text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-default)] text-[var(--text-muted)]"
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
        isDark={isDark}
      />
    </article>
  );
}

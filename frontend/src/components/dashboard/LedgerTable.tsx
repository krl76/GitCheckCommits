import { memo, useEffect, useMemo, useRef, useState } from "react";
import { MoreHorizontal } from "lucide-react";
import type { ContributorSummary, MetricType, TimeBucket } from "../../api/types";
import { usePlural, useT } from "../../i18n";
import { formatCount } from "../../utils/format";
import { intlLocale } from "../../utils/locale";
import { AuthorAvatar } from "../common/AuthorAvatar";
import { exportContributorCardPng } from "./exportCardPng";

/*
  Ledger: one row per contributor, one shared time ruler, one shared Y scale.
  Unlike the card grid there is no per-row axis — every sparkline is drawn from
  the same bucket count and the same sharedMaxY, so rows stay comparable.
*/

const SPARK_WIDTH = 120;
const SPARK_HEIGHT = 24;

const percentFormats = new Map<string, Intl.NumberFormat>();

function formatShare(commits: number, totalCommits: number): string {
  if (totalCommits <= 0) return "—";
  const locale = intlLocale();
  let formatter = percentFormats.get(locale);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
    percentFormats.set(locale, formatter);
  }
  return formatter.format(commits / totalCommits);
}

function Sparkline({ series, bucketCount, maxY }: { series: number[]; bucketCount: number; maxY: number }) {
  const points = useMemo(() => {
    if (bucketCount <= 0) return "";
    const max = Math.max(1, maxY);
    const step = bucketCount > 1 ? SPARK_WIDTH / (bucketCount - 1) : 0;
    const coords: string[] = [];
    for (let i = 0; i < bucketCount; i++) {
      const value = series[i] ?? 0;
      const ratio = Math.min(1, Math.max(0, value / max));
      const x = bucketCount > 1 ? i * step : SPARK_WIDTH / 2;
      const y = SPARK_HEIGHT - 1 - ratio * (SPARK_HEIGHT - 2);
      coords.push(`${x.toFixed(2)},${y.toFixed(2)}`);
    }
    return coords.join(" ");
  }, [series, bucketCount, maxY]);

  return (
    <svg
      width={SPARK_WIDTH}
      height={SPARK_HEIGHT}
      viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
      className="block"
      aria-hidden="true"
    >
      <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth={1} />
    </svg>
  );
}

interface RowProps {
  contributor: ContributorSummary;
  buckets: TimeBucket[];
  bucketCount: number;
  sharedMaxY: number;
  metric: MetricType;
  avatarsOnline: boolean;
  multiRepo: boolean;
  commitsOnly: boolean;
  share: string;
  onSelect: (contributorKey: string) => void;
  onMergeAlias: () => void;
}

const LedgerRow = memo(function LedgerRow({
  contributor,
  buckets,
  bucketCount,
  sharedMaxY,
  metric,
  avatarsOnline,
  multiRepo,
  commitsOnly,
  share,
  onSelect,
  onMergeAlias,
}: RowProps) {
  const t = useT();
  const plural = usePlural();
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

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

  const repoBreakdownTitle = useMemo(
    () => contributor.repoBreakdown.map((rb) => `${rb.repoName}: ${formatCount(rb.commits)}`).join("\n"),
    [contributor.repoBreakdown]
  );

  return (
    <tr className="relative hover:bg-[var(--bg-elevated)]">
      <td className="w-12 px-3 py-2 text-right">
        {/*
          The row is the click target, but the interactive element is a real
          button stretched over it — a <tr onClick> is unreachable by keyboard.
          Inner controls sit above it with z-10.
        */}
        <button
          type="button"
          onClick={() => onSelect(contributor.key)}
          aria-label={t("openContributorDetails").replace("{name}", contributor.displayName)}
          className="min-h-7 px-2 text-xs rounded-md absolute inset-0 z-0 cursor-pointer"
        />
        <span className="font-mono tabular-nums text-2xs text-[var(--text-muted)]">{contributor.rank}</span>
      </td>

      <td className="px-3 py-2 min-w-0">
        <div className="flex items-center gap-3 min-w-0">
          <AuthorAvatar
            displayName={contributor.displayName}
            avatarColor={contributor.avatarColor}
            candidates={contributor.avatarCandidates}
            onlineEnabled={avatarsOnline}
            sizeClass="w-7 h-7"
            textSizeClass="text-2xs"
          />
          <div className="min-w-0">
            <div className="text-xs font-medium text-[var(--text-primary)] truncate">{contributor.displayName}</div>
            <div className="flex items-center gap-2 text-2xs text-[var(--text-muted)] min-w-0">
              <span className="truncate">{contributor.primaryEmail}</span>
              {multiRepo && contributor.repoBreakdown.length > 0 && (
                <span className="shrink-0" title={repoBreakdownTitle}>
                  {plural("reposCountPlural", contributor.repoBreakdown.length)}
                </span>
              )}
            </div>
          </div>
        </div>
      </td>

      <td className="w-20 px-3 py-2 text-right font-mono tabular-nums text-xs text-[var(--text-primary)]">
        {formatCount(contributor.commits)}
      </td>

      {!commitsOnly && (
        <>
          <td className="w-24 px-3 py-2 text-right font-mono tabular-nums text-xs text-[var(--stat-add)]">
            +{formatCount(contributor.additions)}
          </td>
          <td className="w-24 px-3 py-2 text-right font-mono tabular-nums text-xs text-[var(--stat-del)]">
            −{formatCount(contributor.deletions)}
          </td>
        </>
      )}

      <td className="w-[144px] px-3 py-2">
        <Sparkline series={contributor.series} bucketCount={bucketCount} maxY={sharedMaxY} />
      </td>

      <td className="w-16 px-3 py-2 text-right font-mono tabular-nums text-xs text-[var(--text-muted)]">{share}</td>

      <td className="w-10 px-2 py-2">
        <div ref={menuContainerRef} className="relative z-10 flex justify-end">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((o) => !o);
            }}
            title={t("cardActions")}
            className="min-h-7 min-w-7 p-0 text-xs rounded-md inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          {menuOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute right-0 top-7 z-20 w-40 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-lg py-1 text-xs"
            >
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onSelect(contributor.key);
                }}
                className="min-h-8 px-3 text-xs rounded-md w-full text-left hover:bg-[var(--bg-elevated)]"
              >
                {t("viewDetails")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onMergeAlias();
                }}
                className="min-h-8 px-3 text-xs rounded-md w-full text-left hover:bg-[var(--bg-elevated)]"
              >
                {t("mergeAlias")}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  void exportContributorCardPng({
                    contributor,
                    buckets,
                    sharedMaxY,
                    metric,
                    avatarsOnline,
                    multiRepo,
                    commitsOnly,
                  });
                }}
                className="min-h-8 px-3 text-xs rounded-md w-full text-left hover:bg-[var(--bg-elevated)]"
              >
                {t("exportCardPng")}
              </button>
            </div>
          )}
        </div>
      </td>
    </tr>
  );
});

interface Props {
  contributors: ContributorSummary[];
  buckets: TimeBucket[];
  sharedMaxY: number;
  metric: MetricType;
  avatarsOnline: boolean;
  multiRepo: boolean;
  commitsOnly?: boolean;
  totalCommits: number;
  onSelect: (contributorKey: string) => void;
  onMergeAlias: () => void;
}

export function LedgerTable({
  contributors,
  buckets,
  sharedMaxY,
  metric,
  avatarsOnline,
  multiRepo,
  commitsOnly = false,
  totalCommits,
  onSelect,
  onMergeAlias,
}: Props) {
  const t = useT();

  // One bucket count for every row — that is the shared time ruler.
  const bucketCount = useMemo(
    () => contributors.reduce((max, c) => Math.max(max, c.series.length), buckets.length),
    [contributors, buckets]
  );

  return (
    /* no border of its own: the dashboard frame already draws one around the stack */
    <div>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-2xs text-[var(--text-muted)] border-b border-[var(--border-default)]">
            <th scope="col" className="w-12 px-3 py-2 text-right font-medium">
              {t("ledgerRankColumn")}
            </th>
            <th scope="col" className="px-3 py-2 text-left font-medium">
              {t("ledgerAuthorColumn")}
            </th>
            <th scope="col" className="w-20 px-3 py-2 text-right font-medium whitespace-nowrap">
              {t("commitsColumn")}
            </th>
            {!commitsOnly && (
              <>
                <th scope="col" className="w-24 px-3 py-2 text-right font-medium whitespace-nowrap">
                  {t("colorAdditions")}
                </th>
                <th scope="col" className="w-24 px-3 py-2 text-right font-medium whitespace-nowrap">
                  {t("colorDeletions")}
                </th>
              </>
            )}
            <th scope="col" className="w-[144px] px-3 py-2 text-left font-medium">
              {t("ledgerActivityColumn")}
            </th>
            <th scope="col" className="w-16 px-3 py-2 text-right font-medium whitespace-nowrap">
              {t("shareColumn")}
            </th>
            <th scope="col" className="w-10 px-2 py-2">
              <span className="sr-only">{t("cardActions")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {contributors.map((c) => (
            <LedgerRow
              key={c.key}
              contributor={c}
              buckets={buckets}
              bucketCount={bucketCount}
              sharedMaxY={sharedMaxY}
              metric={metric}
              avatarsOnline={avatarsOnline}
              multiRepo={multiRepo}
              commitsOnly={commitsOnly}
              share={formatShare(c.commits, totalCommits)}
              onSelect={onSelect}
              onMergeAlias={onMergeAlias}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

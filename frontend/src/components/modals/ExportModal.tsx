import type React from "react";
import { useEffect, useState } from "react";
import { X, FileSpreadsheet, FileJson, FileText, Image, Loader2, Copy, Check } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import type * as echarts from "echarts";
import { api } from "../../api/client";
import { useAppStore } from "../../store/useAppStore";
import { useT } from "../../i18n";
import { captureElementToPng, formatExportError } from "../../utils/exportPng";
import { chartTokens } from "../../utils/tokens";
import { formatCount, formatShortDate } from "../../utils/format";
import { InlineError } from "../common/InlineError";
import { Modal } from "./Modal";

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  getDashboardEl: () => HTMLElement | null;
  getOverviewChart: () => echarts.ECharts | null;
}

type ExportKind = "csv-summary" | "csv-commits" | "xlsx" | "json" | "html" | "png-chart" | "png-dashboard";

interface ExportTileProps {
  icon: React.ReactNode;
  title: string;
  desc: string;
  busy?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

function ExportTile({ icon, title, desc, busy = false, disabled = false, onClick }: ExportTileProps) {
  const t = useT();
  return (
    <button
      type="button"
      disabled={disabled}
      aria-busy={busy || undefined}
      onClick={onClick}
      title={desc}
      className="min-h-8 px-3 text-xs rounded-md w-full flex items-center gap-2 border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] hover:border-[var(--border-strong)] text-left disabled:opacity-60 cursor-pointer"
    >
      {busy ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--accent)] shrink-0" aria-hidden="true" />
      ) : (
        <span className="shrink-0 flex">{icon}</span>
      )}
      <span className="truncate font-medium">{busy ? t("exportingLabel") : title}</span>
    </button>
  );
}

export function ExportModal({ open, onClose, getDashboardEl, getOverviewChart }: ExportModalProps) {
  const t = useT();
  const {
    buildQuery,
    setToast,
    dashboard,
    repos,
    selectedRepoIds,
    branchMode,
    branchName,
    fromUnix,
    toUnix,
  } = useAppStore(
    useShallow((s) => ({
      buildQuery: s.buildQuery,
      setToast: s.setToast,
      dashboard: s.dashboard,
      repos: s.repos,
      selectedRepoIds: s.selectedRepoIds,
      branchMode: s.branchMode,
      branchName: s.branchName,
      fromUnix: s.fromUnix,
      toUnix: s.toUnix,
    }))
  );
  const [busyKind, setBusyKind] = useState<ExportKind | null>(null);
  const [error, setError] = useState("");
  const [copiedMd, setCopiedMd] = useState(false);

  useEffect(() => {
    if (open) {
      setError("");
      setBusyKind(null);
      setCopiedMd(false);
    }
  }, [open]);

  if (!open) return null;

  const buildMarkdownReport = (): string => {
    const selectedNames = repos
      .filter((r) => selectedRepoIds.includes(r.id))
      .map((r) => r.name);
    const repoLabel = selectedNames.length > 0 ? selectedNames.join(", ") : "Repository";
    const branchLabel =
      branchMode === "all" ? "all branches" : branchMode === "specific" && branchName ? branchName : "default branch";
    const periodLabel =
      fromUnix && toUnix
        ? `${formatShortDate(fromUnix)} – ${formatShortDate(toUnix)}`
        : fromUnix
        ? `From ${formatShortDate(fromUnix)}`
        : toUnix
        ? `Until ${formatShortDate(toUnix)}`
        : "All time";

    const lines: string[] = [
      `## GitCheckCommits Report — ${repoLabel}`,
      "",
      `- **Period:** ${periodLabel}`,
      `- **Branch:** ${branchLabel}`,
      `- **Total commits:** ${formatCount(dashboard?.totalCommits ?? 0)}`,
      `- **Lines changed:** +${formatCount(dashboard?.totalAdditions ?? 0)} / -${formatCount(dashboard?.totalDeletions ?? 0)}`,
      "",
      "| # | Contributor | Commits | Additions | Deletions |",
      "|---:|---|---:|---:|---:|",
    ];

    const contributors = dashboard?.contributors ?? [];
    for (const c of contributors.slice(0, 20)) {
      lines.push(
        `| ${c.rank} | ${c.displayName} | ${formatCount(c.commits)} | +${formatCount(c.additions)} | -${formatCount(c.deletions)} |`
      );
    }
    return lines.join("\n");
  };

  const handleCopyMarkdown = async () => {
    setError("");
    try {
      const md = buildMarkdownReport();
      await navigator.clipboard.writeText(md);
      setCopiedMd(true);
      setToast(t("copiedBang"));
      window.setTimeout(() => setCopiedMd(false), 2000);
    } catch (err) {
      const msg = formatExportError(err);
      setError(msg);
      setToast(msg);
    }
  };

  const runExport = async (kind: ExportKind, fn: () => Promise<string>) => {
    if (busyKind) return;
    setError("");
    setBusyKind(kind);
    try {
      const path = await fn();
      if (path) setToast(`${t("savedTo")} ${path}`);
      onClose();
    } catch (err) {
      const msg = formatExportError(err);
      setError(msg);
      setToast(msg);
    } finally {
      setBusyKind(null);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={t("exportReportTitle")} panelClassName="max-w-lg">
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold">{t("exportReportTitle")}</h2>
          <button onClick={onClose} aria-label={t("close")} className="min-h-7 px-2 text-xs rounded-md hover:bg-[var(--bg-elevated)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <section className="space-y-1">
            <h3 className="text-2xs font-medium text-[var(--text-muted)]">{t("exportDataGroup")}</h3>
            <div className="grid grid-cols-2 gap-1">
              <ExportTile
                icon={<FileSpreadsheet className="w-3.5 h-3.5 text-[var(--stat-add)]" />}
                title={t("csvSummaryTitle")}
                desc={t("csvSummaryDesc")}
                busy={busyKind === "csv-summary"}
                disabled={busyKind !== null}
                onClick={() => void runExport("csv-summary", () => api.exportCSV(buildQuery(), "summary"))}
              />
              <ExportTile
                icon={<FileSpreadsheet className="w-3.5 h-3.5 text-[var(--accent)]" />}
                title={t("csvCommitsTitle")}
                desc={t("csvCommitsDesc")}
                busy={busyKind === "csv-commits"}
                disabled={busyKind !== null}
                onClick={() => void runExport("csv-commits", () => api.exportCSV(buildQuery(), "commits"))}
              />
              <ExportTile
                icon={<FileSpreadsheet className="w-3.5 h-3.5 text-[var(--stat-add)]" />}
                title={t("xlsxReportTitle")}
                desc={t("xlsxReportDesc")}
                busy={busyKind === "xlsx"}
                disabled={busyKind !== null}
                onClick={() => void runExport("xlsx", () => api.exportXLSX(buildQuery()))}
              />
              <ExportTile
                icon={<FileJson className="w-3.5 h-3.5 text-[var(--stat-warn)]" />}
                title={t("jsonReportTitle")}
                desc={t("jsonReportDesc")}
                busy={busyKind === "json"}
                disabled={busyKind !== null}
                onClick={() => void runExport("json", () => api.exportJSON(buildQuery()))}
              />
              <ExportTile
                icon={<FileText className="w-3.5 h-3.5 text-[var(--text-muted)]" />}
                title={t("htmlReportTitle")}
                desc={t("htmlReportDesc")}
                busy={busyKind === "html"}
                disabled={busyKind !== null}
                onClick={() => void runExport("html", () => api.exportHTML(buildQuery()))}
              />
            </div>
          </section>

          <section className="space-y-1">
            <h3 className="text-2xs font-medium text-[var(--text-muted)]">{t("exportImageGroup")}</h3>
            <div className="grid grid-cols-2 gap-1">
              <ExportTile
                icon={<Image className="w-3.5 h-3.5 text-[var(--accent)]" />}
                title={t("pngOverviewTitle")}
                desc={t("pngOverviewDesc")}
                busy={busyKind === "png-chart"}
                disabled={busyKind !== null}
                onClick={() =>
                  void runExport("png-chart", async () => {
                    const overviewChart = getOverviewChart();
                    if (!overviewChart) {
                      throw new Error("Overview chart is not ready yet.");
                    }
                    const canvasBg = getComputedStyle(document.documentElement).getPropertyValue("--bg-canvas").trim();
                    const dataUrl = overviewChart.getDataURL({
                      type: "png",
                      pixelRatio: 2,
                      backgroundColor: canvasBg || chartTokens().bgCanvas,
                    });
                    return api.savePNGFile("commits-over-time.png", dataUrl);
                  })
                }
              />
              <ExportTile
                icon={<Image className="w-3.5 h-3.5 text-[var(--accent)]" />}
                title={t("pngDashboardTitle")}
                desc={t("pngDashboardDesc")}
                busy={busyKind === "png-dashboard"}
                disabled={busyKind !== null}
                onClick={() =>
                  void runExport("png-dashboard", async () => {
                    const dashboardEl = getDashboardEl();
                    if (!dashboardEl) {
                      throw new Error("Dashboard is not ready to export yet.");
                    }
                    const dataUrl = await captureElementToPng(dashboardEl);
                    return api.savePNGFile("contributors-dashboard.png", dataUrl);
                  })
                }
              />
              <ExportTile
                icon={
                  copiedMd ? (
                    <Check className="w-3.5 h-3.5 text-[var(--stat-add)]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[var(--accent)]" />
                  )
                }
                title={copiedMd ? t("copiedBang") : t("copyMarkdownTitle")}
                desc={t("copyMarkdownDesc")}
                disabled={busyKind !== null}
                onClick={() => void handleCopyMarkdown()}
              />
            </div>
          </section>
        </div>

        {error && <InlineError>{error}</InlineError>}
      </div>
    </Modal>
  );
}

import { useEffect, useState } from "react";
import { X, FileSpreadsheet, FileJson, Image, Loader2 } from "lucide-react";
import type * as echarts from "echarts";
import { api } from "../../api/client";
import { useAppStore } from "../../store/useAppStore";
import { captureElementToPng, formatExportError } from "../../utils/exportPng";
import { useEscapeKey } from "./useEscapeKey";

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  getDashboardEl: () => HTMLElement | null;
  getOverviewChart: () => echarts.ECharts | null;
}

type ExportKind = "csv-summary" | "csv-commits" | "json" | "png-chart" | "png-dashboard";

export function ExportModal({ open, onClose, getDashboardEl, getOverviewChart }: ExportModalProps) {
  const { buildQuery, settings, setToast } = useAppStore();
  const [busyKind, setBusyKind] = useState<ExportKind | null>(null);
  const [error, setError] = useState("");

  useEscapeKey(open, onClose);

  useEffect(() => {
    if (open) {
      setError("");
      setBusyKind(null);
    }
  }, [open]);

  if (!open) return null;

  const runExport = async (kind: ExportKind, fn: () => Promise<string>) => {
    if (busyKind) return;
    setError("");
    setBusyKind(kind);
    try {
      const path = await fn();
      if (path) setToast(`Saved to ${path}`);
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
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Export Report</h2>
          <button onClick={onClose} aria-label="Close" className="p-1 rounded hover:bg-[var(--bg-elevated)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <button
            disabled={busyKind !== null}
            onClick={() => void runExport("csv-summary", () => api.exportCSV(buildQuery(), "summary"))}
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left disabled:opacity-60"
          >
            {busyKind === "csv-summary" ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#3fb950] shrink-0" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-[#3fb950] shrink-0" />
            )}
            <div>
              <div className="font-medium">CSV — Contributors Summary</div>
              <div className="text-[var(--text-muted)]">Rank, author, email, commits, additions, deletions</div>
            </div>
          </button>

          <button
            disabled={busyKind !== null}
            onClick={() => void runExport("csv-commits", () => api.exportCSV(buildQuery(), "commits"))}
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left disabled:opacity-60"
          >
            {busyKind === "csv-commits" ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#58a6ff] shrink-0" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-[#58a6ff] shrink-0" />
            )}
            <div>
              <div className="font-medium">CSV — Detailed Commit Log</div>
              <div className="text-[var(--text-muted)]">Every commit in the active range with filtered diff stats</div>
            </div>
          </button>

          <button
            disabled={busyKind !== null}
            onClick={() => void runExport("json", () => api.exportJSON(buildQuery()))}
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left disabled:opacity-60"
          >
            {busyKind === "json" ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#d29922] shrink-0" />
            ) : (
              <FileJson className="w-4 h-4 text-[#d29922] shrink-0" />
            )}
            <div>
              <div className="font-medium">JSON — Full Analytics Report</div>
              <div className="text-[var(--text-muted)]">Query filters, timelines, and contributor metrics</div>
            </div>
          </button>

          <button
            disabled={busyKind !== null}
            onClick={() =>
              void runExport("png-chart", async () => {
                const overviewChart = getOverviewChart();
                if (!overviewChart) {
                  throw new Error("Overview chart is not ready yet.");
                }
                const dataUrl = overviewChart.getDataURL({
                  type: "png",
                  pixelRatio: 2,
                  backgroundColor: settings.theme === "dark" ? "#0d1117" : "#ffffff",
                });
                return api.savePNGFile("commits-over-time.png", dataUrl);
              })
            }
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left disabled:opacity-60"
          >
            {busyKind === "png-chart" ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#8957e5] shrink-0" />
            ) : (
              <Image className="w-4 h-4 text-[#8957e5] shrink-0" />
            )}
            <div>
              <div className="font-medium">PNG — Overview Chart</div>
              <div className="text-[var(--text-muted)]">2x crisp snapshot of Commits over time</div>
            </div>
          </button>

          <button
            disabled={busyKind !== null}
            onClick={() =>
              void runExport("png-dashboard", async () => {
                const dashboardEl = getDashboardEl();
                if (!dashboardEl) {
                  throw new Error("Dashboard is not ready to export yet.");
                }
                const dataUrl = await captureElementToPng(dashboardEl, settings.theme === "dark");
                return api.savePNGFile("contributors-dashboard.png", dataUrl);
              })
            }
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left disabled:opacity-60"
          >
            {busyKind === "png-dashboard" ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#db61a2] shrink-0" />
            ) : (
              <Image className="w-4 h-4 text-[#db61a2] shrink-0" />
            )}
            <div>
              <div className="font-medium">PNG — Full Contributors Dashboard</div>
              <div className="text-[var(--text-muted)]">Overview chart + visible contributor cards</div>
            </div>
          </button>
        </div>

        {error && (
          <div className="p-2.5 rounded border border-[#f85149]/60 bg-[#f85149]/10 text-[#f85149] break-words">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}

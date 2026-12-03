import { X, FileSpreadsheet, FileJson, Image } from "lucide-react";
import { toPng } from "html-to-image";
import type * as echarts from "echarts";
import { api } from "../../api/client";
import { useAppStore } from "../../store/useAppStore";
import { useEscapeKey } from "./useEscapeKey";

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  getDashboardEl: () => HTMLElement | null;
  getOverviewChart: () => echarts.ECharts | null;
}

export function ExportModal({ open, onClose, getDashboardEl, getOverviewChart }: ExportModalProps) {
  const { buildQuery, settings, setToast } = useAppStore();

  useEscapeKey(open, onClose);

  if (!open) return null;

  const runExport = async (fn: () => Promise<string>) => {
    try {
      const path = await fn();
      if (path) setToast(`Saved to ${path}`);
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
          <h2 className="text-sm font-semibold">Export Report</h2>
          <button onClick={onClose} aria-label="Close" className="p-1 rounded hover:bg-[var(--bg-elevated)]">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2">
          <button
            onClick={() => void runExport(() => api.exportCSV(buildQuery(), "summary"))}
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#3fb950]" />
            <div>
              <div className="font-medium">CSV — Contributors Summary</div>
              <div className="text-[var(--text-muted)]">Rank, author, email, commits, additions, deletions</div>
            </div>
          </button>

          <button
            onClick={() => void runExport(() => api.exportCSV(buildQuery(), "commits"))}
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left"
          >
            <FileSpreadsheet className="w-4 h-4 text-[#58a6ff]" />
            <div>
              <div className="font-medium">CSV — Detailed Commit Log</div>
              <div className="text-[var(--text-muted)]">Every commit in the active range with filtered diff stats</div>
            </div>
          </button>

          <button
            onClick={() => void runExport(() => api.exportJSON(buildQuery()))}
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left"
          >
            <FileJson className="w-4 h-4 text-[#d29922]" />
            <div>
              <div className="font-medium">JSON — Full Analytics Report</div>
              <div className="text-[var(--text-muted)]">Query filters, timelines, and contributor metrics</div>
            </div>
          </button>

          <button
            onClick={() =>
              void runExport(async () => {
                const overviewChart = getOverviewChart();
                if (overviewChart) {
                  const dataUrl = overviewChart.getDataURL({
                    type: "png",
                    pixelRatio: 2,
                    backgroundColor: settings.theme === "dark" ? "#0d1117" : "#ffffff",
                  });
                  return api.savePNGFile("commits-over-time.png", dataUrl);
                }
                return "";
              })
            }
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left"
          >
            <Image className="w-4 h-4 text-[#8957e5]" />
            <div>
              <div className="font-medium">PNG — Overview Chart</div>
              <div className="text-[var(--text-muted)]">2x crisp snapshot of Commits over time</div>
            </div>
          </button>

          <button
            onClick={() =>
              void runExport(async () => {
                const dashboardEl = getDashboardEl();
                if (!dashboardEl) return "";
                const dataUrl = await toPng(dashboardEl, {
                  pixelRatio: 2,
                  backgroundColor: settings.theme === "dark" ? "#0d1117" : "#ffffff",
                });
                return api.savePNGFile("contributors-dashboard.png", dataUrl);
              })
            }
            className="w-full flex items-center gap-3 p-3 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)] text-left"
          >
            <Image className="w-4 h-4 text-[#db61a2]" />
            <div>
              <div className="font-medium">PNG — Full Contributors Dashboard</div>
              <div className="text-[var(--text-muted)]">Overview chart + visible contributor cards</div>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
}

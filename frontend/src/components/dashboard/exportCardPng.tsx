import { createRoot } from "react-dom/client";
import type { ContributorSummary, MetricType, TimeBucket } from "../../api/types";
import { api } from "../../api/client";
import { useAppStore } from "../../store/useAppStore";
import { captureElementToPng, formatExportError } from "../../utils/exportPng";
import { ContributorCard } from "./ContributorCard";

export interface CardExportOptions {
  contributor: ContributorSummary;
  buckets: TimeBucket[];
  sharedMaxY: number;
  metric: MetricType;
  avatarsOnline: boolean;
  multiRepo: boolean;
  commitsOnly?: boolean;
}

function nextPaint(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}

/*
  html-to-image cannot turn a <tr> into a usable picture, so the ledger keeps
  "Export card PNG" by mounting a real ContributorCard off-screen, capturing
  that, and unmounting it again. Off-screen (not hidden) so the card still has
  a layout box for the rasteriser.
*/
export async function exportContributorCardPng({
  contributor,
  buckets,
  sharedMaxY,
  metric,
  avatarsOnline,
  multiRepo,
  commitsOnly = false,
}: CardExportOptions): Promise<void> {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:360px;pointer-events:none;";
  document.body.appendChild(host);
  const root = createRoot(host);

  try {
    root.render(
      <ContributorCard
        contributor={contributor}
        buckets={buckets}
        sharedMaxY={sharedMaxY}
        metric={metric}
        avatarsOnline={avatarsOnline}
        multiRepo={multiRepo}
        commitsOnly={commitsOnly}
        onSelect={() => {}}
        onMergeAlias={() => {}}
      />
    );
    await nextPaint();
    const card = host.querySelector("article");
    if (!card) throw new Error("Card was not rendered.");
    const dataUrl = await captureElementToPng(card);
    await api.savePNGFile(`${contributor.displayName.replace(/\s+/g, "_")}.png`, dataUrl);
  } catch (err) {
    useAppStore.getState().setToast(formatExportError(err));
  } finally {
    root.unmount();
    host.remove();
  }
}

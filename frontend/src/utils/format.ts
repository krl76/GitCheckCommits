import type { PeriodPreset } from "../api/types";

export function formatCount(n: number): string {
  return Math.trunc(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export function formatShortDate(unixSec: number): string {
  if (!unixSec) return "";
  return new Date(unixSec * 1000).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatAxisMonth(unixSec: number): string {
  return new Date(unixSec * 1000).toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function formatRelativeSync(unixSec: number | null): string {
  if (!unixSec) return "Never synced";
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  if (diff < 60) return "Just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || "?";
}

export function computePeriodBounds(
  preset: PeriodPreset,
  maxTs: number
): { fromUnix: number | null; toUnix: number | null } {
  if (preset === "all" || !maxTs) {
    return { fromUnix: null, toUnix: null };
  }
  const days = preset === "30d" ? 30 : preset === "3m" ? 90 : 365;
  return {
    fromUnix: Math.max(0, maxTs - days * 86400),
    toUnix: maxTs,
  };
}

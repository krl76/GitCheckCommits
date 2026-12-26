import type { PeriodPreset } from "../api/types";
import { intlLocale } from "./locale";

const dateFormatterCache = new Map<string, Intl.DateTimeFormat>();
const numberFormatterCache = new Map<string, Intl.NumberFormat>();
const rtfFormatterCache = new Map<string, Intl.RelativeTimeFormat>();

export function getDateFormatter(
  locale: string,
  options: Intl.DateTimeFormatOptions
): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let fmt = dateFormatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, options);
    dateFormatterCache.set(key, fmt);
  }
  return fmt;
}

function getNumberFormatter(locale: string): Intl.NumberFormat {
  let fmt = numberFormatterCache.get(locale);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale);
    numberFormatterCache.set(locale, fmt);
  }
  return fmt;
}

function getRelativeTimeFormatter(locale: string): Intl.RelativeTimeFormat {
  let fmt = rtfFormatterCache.get(locale);
  if (!fmt) {
    fmt = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
    rtfFormatterCache.set(locale, fmt);
  }
  return fmt;
}

export function formatCount(n: number): string {
  return getNumberFormatter(intlLocale()).format(Math.trunc(n));
}

export function formatShortDate(unixSec: number): string {
  if (!unixSec) return "";
  return getDateFormatter(intlLocale(), {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(unixSec * 1000);
}

export function formatAxisMonth(unixSec: number): string {
  return getDateFormatter(intlLocale(), {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(unixSec * 1000);
}

export function formatRelativeSync(unixSec: number | null, neverSynced = "Never synced"): string {
  if (!unixSec) return neverSynced;
  const diff = Math.max(0, Math.floor(Date.now() / 1000) - unixSec);
  const rtf = getRelativeTimeFormatter(intlLocale());
  if (diff < 60) return rtf.format(0, "second");
  if (diff < 3600) return rtf.format(-Math.floor(diff / 60), "minute");
  if (diff < 86400) return rtf.format(-Math.floor(diff / 3600), "hour");
  return rtf.format(-Math.floor(diff / 86400), "day");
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

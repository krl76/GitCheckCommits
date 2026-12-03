import { computePeriodBounds, formatAxisMonth, formatCount, formatShortDate, getInitials } from "./format";

describe("format utilities", () => {
  it("formats large counts with spaces like GitHub RU/intl", () => {
    expect(formatCount(15661)).toBe("15 661");
    expect(formatCount(94)).toBe("94");
  });

  it("extracts initials cleanly", () => {
    expect(getInitials("Kirill K")).toBe("KK");
    expect(getInitials("krl76")).toBe("KR");
  });

  it("computes period preset bounds relative to maxTimestamp", () => {
    const maxTs = 1767225600; // 2026-01-01 UTC
    expect(computePeriodBounds("all", maxTs)).toEqual({ fromUnix: null, toUnix: null });
    const d30 = computePeriodBounds("30d", maxTs);
    expect(d30.toUnix).toBe(maxTs);
    expect(d30.fromUnix).toBe(maxTs - 30 * 86400);
  });

  it("formats bucket timestamps in UTC regardless of local timezone", () => {
    // 2025-01-01T00:00:00Z
    expect(formatShortDate(1735689600)).toBe("Jan 1, 2025");
    expect(formatAxisMonth(1735689600)).toBe("Jan 2025");
    // 2025-01-31T23:00:00Z (stays Jan 31 / Jan 2025 even in UTC+ timezones)
    expect(formatShortDate(1738364400)).toBe("Jan 31, 2025");
    expect(formatAxisMonth(1738364400)).toBe("Jan 2025");
  });
});

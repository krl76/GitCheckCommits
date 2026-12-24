/*
  Wails rejects with the Go error as a string, which for a wrapped error is
  `Error: {"error":"database is locked"}`. Users should never see that.
*/
export function errorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const trimmed = raw.replace(/^Error:\s*/, "").trim();
  try {
    const parsed = JSON.parse(trimmed) as { error?: string; message?: string };
    const inner = parsed.error ?? parsed.message;
    if (inner) return inner;
  } catch {
    /* not JSON — keep the plain text */
  }
  return trimmed || "unknown error";
}

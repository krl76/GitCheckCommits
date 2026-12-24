/*
  Feature flags. Everything here is read once at module load: flags gate whole
  component trees, not per-render behaviour, so a reload is the intended way to
  flip them.

  A flag is on when either the build-time env var or the localStorage override
  says so — the storage escape hatch lets a QA/user try a redesign without
  rebuilding the desktop bundle.
*/

const STORAGE_PREFIX = "gcc.";

function readStorageFlag(key: string): boolean {
  try {
    // typeof guard first: in some webviews merely touching localStorage throws.
    if (typeof localStorage === "undefined") return false;
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

export const LEDGER_GRID: boolean =
  import.meta.env.VITE_LEDGER_GRID === "1" || readStorageFlag(`${STORAGE_PREFIX}ledgerGrid`);

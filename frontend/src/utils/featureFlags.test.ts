import { afterEach, describe, expect, it, vi } from "vitest";

const KEY = "gcc.ledgerGrid";

async function readFlag(): Promise<boolean> {
  vi.resetModules();
  const mod = await import("./featureFlags");
  return mod.LEDGER_GRID;
}

describe("feature flags", () => {
  afterEach(() => {
    localStorage.removeItem(KEY);
    vi.unstubAllEnvs();
  });

  it("keeps the ledger off by default", async () => {
    expect(await readFlag()).toBe(false);
  });

  it("turns the ledger on with localStorage gcc.ledgerGrid=1", async () => {
    localStorage.setItem(KEY, "1");
    expect(await readFlag()).toBe(true);
  });

  it("ignores any other localStorage value", async () => {
    localStorage.setItem(KEY, "true");
    expect(await readFlag()).toBe(false);
  });

  it("turns the ledger on with VITE_LEDGER_GRID=1", async () => {
    vi.stubEnv("VITE_LEDGER_GRID", "1");
    expect(await readFlag()).toBe(true);
  });

  it("treats an unreadable localStorage as off", async () => {
    const original = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("storage denied");
      },
    });
    try {
      expect(await readFlag()).toBe(false);
    } finally {
      if (original) Object.defineProperty(window, "localStorage", original);
    }
  });
});

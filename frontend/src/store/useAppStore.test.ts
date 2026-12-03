import { vi } from "vitest";

vi.mock("../api/client", () => ({
  api: {
    listBranches: vi.fn().mockResolvedValue(["main"]),
    getDashboard: vi.fn().mockResolvedValue(null),
  },
}));

import { useAppStore } from "./useAppStore";

describe("useAppStore", () => {
  it("toggles repository selection without duplicating IDs", () => {
    useAppStore.setState({ selectedRepoIds: [1] });
    useAppStore.getState().toggleRepoSelection(2);
    expect(useAppStore.getState().selectedRepoIds).toEqual([1, 2]);
    useAppStore.getState().toggleRepoSelection(1);
    expect(useAppStore.getState().selectedRepoIds).toEqual([2]);
  });
});

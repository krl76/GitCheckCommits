import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { useAppStore } from "../../store/useAppStore";
import { FilterHeader } from "./FilterHeader";

const dashboard = {
  resolvedGranularity: "week",
  minTimestamp: 1700000000,
  maxTimestamp: 1700604800,
  windowStart: 1700000000,
  windowEnd: 1700604800,
  totalCommits: 57,
  totalAdditions: 1650,
  totalDeletions: 405,
  fullTimeline: [],
  windowBuckets: [],
  sharedMaxY: 0,
  contributors: [
    { key: "a", groupId: 1, rank: 1, displayName: "Alice", primaryEmail: "a@x", avatarColor: "#12626e", commits: 42, additions: 1250, deletions: 310, series: [], repoBreakdown: [] },
    { key: "b", groupId: 2, rank: 2, displayName: "Bob", primaryEmail: "b@x", avatarColor: "#12626e", commits: 15, additions: 400, deletions: 95, series: [], repoBreakdown: [] },
  ],
  noiseImpact: { excludedFiles: 0, excludedAdditions: 0, excludedDeletions: 0, activeRulesCount: 0 },
};

describe("FilterHeader", () => {
  beforeEach(() => {
    useAppStore.setState({ dashboard: dashboard as never, repos: [], selectedRepoIds: [], branches: [] });
  });

  it("shows the totals once, as a KPI strip", () => {
    render(<FilterHeader onOpenExport={vi.fn()} onOpenNoise={vi.fn()} />);
    expect(screen.getByText("57")).toBeTruthy();
    expect(screen.getByText("+1,650")).toBeTruthy();
    expect(screen.getByText("−405")).toBeTruthy();
  });

  it("keeps the secondary toggles behind the Filters disclosure", () => {
    const onOpenNoise = vi.fn();
    render(<FilterHeader onOpenExport={vi.fn()} onOpenNoise={onOpenNoise} />);

    // collapsed: no checkbox in the accessibility tree
    expect(screen.queryByRole("checkbox")).toBeNull();

    const trigger = screen.getByRole("button", { name: /filters/i });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByRole("checkbox").length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole("button", { name: "Configure noise rules" }));
    expect(onOpenNoise).toHaveBeenCalled();
  });
});

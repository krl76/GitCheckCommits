import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { vi } from "vitest";

vi.mock("../../utils/exportPng", () => ({
  captureElementToPng: vi.fn(async () => "data:image/png;base64,AAAA"),
  formatExportError: (err: unknown) => String(err),
}));

vi.mock("../../api/client", () => ({
  api: { savePNGFile: vi.fn(async () => "") },
}));
import type { ContributorSummary, DashboardResponse } from "../../api/types";
import { useAppStore } from "../../store/useAppStore";
import { api } from "../../api/client";
import { ContributorGrid } from "./ContributorGrid";
import { LedgerTable } from "./LedgerTable";

function makeContributor(index: number, overrides: Partial<ContributorSummary> = {}): ContributorSummary {
  const rank = index + 1;
  return {
    key: `author-${rank}`,
    groupId: rank,
    rank,
    displayName: `Developer ${rank}`,
    primaryEmail: `dev${rank}@example.com`,
    avatarColor: "#1f6feb",
    commits: 100 - index,
    additions: 1000 + rank * 10,
    deletions: 200 + rank * 5,
    series: [1, 2, 3],
    repoBreakdown: [],
    ...overrides,
  };
}

function makeDashboard(contributors: ContributorSummary[]): DashboardResponse {
  return {
    resolvedGranularity: "week",
    minTimestamp: 1700000000,
    maxTimestamp: 1700604800,
    windowStart: 1700000000,
    windowEnd: 1700604800,
    totalCommits: contributors.reduce((sum, c) => sum + c.commits, 0),
    totalAdditions: contributors.reduce((sum, c) => sum + c.additions, 0),
    totalDeletions: contributors.reduce((sum, c) => sum + c.deletions, 0),
    fullTimeline: [{ timestamp: 1700000000, commits: 10, additions: 100, deletions: 20 }],
    windowBuckets: [
      { timestamp: 1700000000, commits: 10, additions: 100, deletions: 20 },
      { timestamp: 1700604800, commits: 5, additions: 50, deletions: 10 },
    ],
    sharedMaxY: 10,
    contributors,
    noiseImpact: { excludedFiles: 0, excludedAdditions: 0, excludedDeletions: 0, activeRulesCount: 0 },
  };
}

const BUCKETS = makeDashboard([]).windowBuckets;

function renderLedger(contributors: ContributorSummary[], overrides: Partial<Parameters<typeof LedgerTable>[0]> = {}) {
  const onSelect = vi.fn();
  const onMergeAlias = vi.fn();
  const view = render(
    <LedgerTable
      contributors={contributors}
      buckets={BUCKETS}
      sharedMaxY={10}
      metric="commits"
      avatarsOnline={false}
      multiRepo={false}
      totalCommits={contributors.reduce((sum, c) => sum + c.commits, 0)}
      onSelect={onSelect}
      onMergeAlias={onMergeAlias}
      {...overrides}
    />
  );
  return { ...view, onSelect, onMergeAlias };
}

function bodyRows(): HTMLElement[] {
  return screen.getAllByRole("row").slice(1);
}

describe("LedgerTable", () => {
  beforeEach(() => {
    useAppStore.setState({ settings: { theme: "dark", avatarsOnlineEnabled: false, gitBinaryPath: "" } });
  });

  it("renders a semantic table with one row per contributor in dashboard order", () => {
    const contributors = [
      makeContributor(0, { displayName: "Carol", key: "carol" }),
      makeContributor(1, { displayName: "Alice", key: "alice" }),
      makeContributor(2, { displayName: "Bob", key: "bob" }),
    ];
    renderLedger(contributors);

    const table = screen.getByRole("table");
    expect(table.querySelector("thead")).toBeTruthy();
    expect(table.querySelector("tbody")).toBeTruthy();
    expect(table.querySelectorAll('thead th[scope="col"]').length).toBeGreaterThanOrEqual(6);

    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(contributors.length + 1);

    const labels = bodyRows().map((row) =>
      within(row).getByRole("button", { name: /^Open details for / }).getAttribute("aria-label")
    );
    expect(labels).toEqual(["Open details for Carol", "Open details for Alice", "Open details for Bob"]);
  });

  it("prints mono rank, commits, +/-, share and never nests interactive elements", () => {
    const contributors = [
      makeContributor(0, { displayName: "Alice", commits: 42, additions: 1250, deletions: 310 }),
      makeContributor(1, { displayName: "Bob", commits: 15, additions: 400, deletions: 95 }),
    ];
    const { container } = renderLedger(contributors);

    const aliceRow = bodyRows()[0];
    const cells = aliceRow.querySelectorAll("td");
    // rank, commits, additions, deletions, share are mono
    expect(cells[0].querySelector("span")?.className).toContain("font-mono");
    expect(cells[2].className).toContain("font-mono");
    expect(cells[3].className).toContain("font-mono");
    expect(cells[4].className).toContain("font-mono");
    expect(cells[cells.length - 2].className).toContain("font-mono");

    expect(screen.getByText("42")).toBeTruthy();
    expect(screen.getByText("+1,250")).toBeTruthy();
    expect(screen.getByText("−310")).toBeTruthy();
    // 42 / 57 = 73.7%
    expect(screen.getByText("73.7%")).toBeTruthy();
    expect(screen.getByText("26.3%")).toBeTruthy();

    // The rank is a bare number: no pill, no border.
    expect(cells[0].textContent).toBe("1");
    expect(cells[0].querySelector(".rounded-full")).toBeNull();

    // Row click target is a single overlay button; nothing nests inside it.
    expect(aliceRow.querySelectorAll("button button")).toHaveLength(0);
    expect(container.querySelectorAll("table table")).toHaveLength(0);
  });

  it("opens the contributor from the row overlay button", () => {
    const contributors = [makeContributor(0, { displayName: "Alice", key: "alice" })];
    const { onSelect } = renderLedger(contributors);

    fireEvent.click(screen.getByRole("button", { name: "Open details for Alice" }));
    expect(onSelect).toHaveBeenCalledWith("alice");
  });

  it("scales every sparkline against the shared max Y and the shared bucket count", () => {
    const contributors = [
      makeContributor(0, { displayName: "Alice", series: [10, 10] }),
      makeContributor(1, { displayName: "Bob", series: [5, 5] }),
    ];
    const { container } = renderLedger(contributors, { sharedMaxY: 10 });

    const lines = [...container.querySelectorAll("polyline")];
    expect(lines).toHaveLength(2);
    for (const line of lines) {
      const svg = line.closest("svg");
      expect(svg?.getAttribute("aria-hidden")).toBe("true");
      expect(svg?.getAttribute("width")).toBe("120");
      expect(svg?.getAttribute("height")).toBe("24");
    }

    const pointsOf = (line: Element) => line.getAttribute("points")?.split(" ") ?? [];
    const yOf = (line: Element) => Number(pointsOf(line)[0].split(",")[1]);
    // Bob's own peak is half of Alice's: with a shared scale he must sit lower.
    expect(yOf(lines[1])).toBeGreaterThan(yOf(lines[0]));
    // Both sparklines cover the same number of buckets — one shared time ruler.
    expect(pointsOf(lines[0])).toHaveLength(2);
    expect(pointsOf(lines[1])).toHaveLength(2);
  });

  it("offers merge alias in the row menu without stealing the row click", () => {
    const contributors = [makeContributor(0, { displayName: "Alice", key: "alice" })];
    const { onSelect, onMergeAlias } = renderLedger(contributors);

    const row = bodyRows()[0];
    fireEvent.click(within(row).getByTitle("Card actions"));
    const mergeItem = within(row).getByText("Merge alias");
    fireEvent.click(mergeItem);

    expect(onMergeAlias).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("exports a card PNG by rendering the card off-screen and cleaning up", async () => {
    const contributors = [makeContributor(0, { displayName: "Alice Smith", key: "alice" })];
    renderLedger(contributors);

    const row = bodyRows()[0];
    fireEvent.click(within(row).getByTitle("Card actions"));
    fireEvent.click(within(row).getByText("Export card PNG"));

    await waitFor(() => {
      expect(api.savePNGFile).toHaveBeenCalledWith("Alice_Smith.png", "data:image/png;base64,AAAA");
    });
    // the temporary card is unmounted again — no leftovers in the document
    await waitFor(() => {
      expect(document.querySelectorAll('div[aria-hidden="true"][style*="-10000px"]')).toHaveLength(0);
    });
  });

  it("drops the ++/-- columns in commits-only mode", () => {
    const contributors = [makeContributor(0, { displayName: "Alice" })];
    renderLedger(contributors, { commitsOnly: true });

    expect(screen.queryByText("Additions")).toBeNull();
    expect(screen.queryByText("Deletions")).toBeNull();
    expect(screen.getByText("Commits")).toBeTruthy();
  });
});

describe("ContributorGrid ledger flag", () => {
  beforeEach(() => {
    useAppStore.setState({
      selectedRepoIds: [1],
      searchAuthor: "",
      metric: "commits",
      repos: [],
      activeAuthorKey: null,
      settings: { theme: "dark", avatarsOnlineEnabled: false, gitBinaryPath: "" },
      dashboard: null,
    });
  });

  it("renders the ledger table when the flag is on", () => {
    useAppStore.setState({
      dashboard: makeDashboard([
        makeContributor(0, { displayName: "Alice", key: "alice" }),
        makeContributor(1, { displayName: "Bob", key: "bob" }),
      ]),
    });

    render(<ContributorGrid onOpenAliases={vi.fn()} enableLedger />);

    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getAllByRole("row")).toHaveLength(3);

    fireEvent.click(screen.getByRole("button", { name: "Open details for Bob" }));
    expect(useAppStore.getState().activeAuthorKey).toBe("bob");
  });

  it("keeps the card grid when the flag is off", () => {
    useAppStore.setState({
      dashboard: makeDashboard([makeContributor(0, { displayName: "Alice", key: "alice" })]),
    });

    render(<ContributorGrid onOpenAliases={vi.fn()} enableLedger={false} />);

    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByText("#1")).toBeTruthy();
  });
});

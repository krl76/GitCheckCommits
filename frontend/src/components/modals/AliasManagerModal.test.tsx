import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { vi } from "vitest";

const { mockListAliases, mockSaveAliasGroup } = vi.hoisted(() => ({
  mockListAliases: vi.fn(),
  mockSaveAliasGroup: vi.fn(),
}));

vi.mock("../../api/client", () => ({
  api: {
    listAliases: mockListAliases,
    saveAliasGroup: mockSaveAliasGroup,
    deleteAliasGroup: vi.fn(),
    importMailmap: vi.fn(),
    listRepos: vi.fn().mockResolvedValue([]),
    listWorkspaces: vi.fn().mockResolvedValue([]),
    listBranches: vi.fn().mockResolvedValue([]),
    getDashboard: vi.fn().mockResolvedValue(null),
  },
}));

import { AliasManagerModal } from "./AliasManagerModal";

describe("AliasManagerModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSaveAliasGroup.mockResolvedValue({ id: 1 });
  });

  it("uses highest-commit author display name instead of raw email when merging with empty name input", async () => {
    mockListAliases.mockResolvedValue({
      groups: [],
      suggestions: [],
      ungrouped: [
        { emailNorm: "neyro.yt@gmail.com", latestName: "seaG7", commitCount: 469 },
        { emailNorm: "alt@example.com", latestName: "seaG7", commitCount: 70 },
      ],
    });

    render(<AliasManagerModal open={true} onClose={vi.fn()} />);

    const checkboxes = await screen.findAllByRole("checkbox");
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[1]);

    const mergeBtn = screen.getByRole("button", { name: /Merge 2/i });
    fireEvent.click(mergeBtn);

    await waitFor(() => {
      expect(mockSaveAliasGroup).toHaveBeenCalledWith(
        expect.objectContaining({
          canonicalName: "seaG7",
          canonicalEmail: "neyro.yt@gmail.com",
          memberEmails: ["neyro.yt@gmail.com", "alt@example.com"],
        })
      );
    });
  });

  it("allows renaming an existing merged group inline", async () => {
    mockListAliases.mockResolvedValue({
      groups: [
        {
          id: 5,
          canonicalName: "neyro.yt@gmail.com",
          canonicalEmail: "neyro.yt@gmail.com",
          avatarColor: "#8957e5",
          memberEmails: ["neyro.yt@gmail.com", "alt@example.com"],
        },
      ],
      suggestions: [],
      ungrouped: [],
    });

    render(<AliasManagerModal open={true} onClose={vi.fn()} />);

    const renameBtn = await screen.findByTitle("Rename group");
    fireEvent.click(renameBtn);

    const input = screen.getByPlaceholderText("Display name") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "seaG7" } });
    fireEvent.click(screen.getByTitle("Save name"));

    await waitFor(() => {
      expect(mockSaveAliasGroup).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 5,
          canonicalName: "seaG7",
        })
      );
    });
  });
});

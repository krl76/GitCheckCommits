import { act, fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";

vi.mock("../../api/client", () => ({
  api: {
    pickLocalDirectory: vi.fn(),
    addLocalRepo: vi.fn(),
    saveWorkspace: vi.fn(),
    deleteWorkspace: vi.fn(),
    removeRepo: vi.fn(),
    openRepoLocation: vi.fn().mockResolvedValue("/cache/private-repo.git"),
    syncRepo: vi.fn().mockResolvedValue(undefined),
    syncRepos: vi.fn().mockResolvedValue(undefined),
    cancelSync: vi.fn().mockResolvedValue(undefined),
    updateRemoteToken: vi.fn().mockResolvedValue(undefined),
  },
}));

import { api } from "../../api/client";
import type { Repository } from "../../api/types";
import { useAppStore } from "../../store/useAppStore";
import { Sidebar } from "./Sidebar";

function makeRemoteRepo(overrides: Partial<Repository> = {}): Repository {
  return {
    id: 7,
    name: "private-repo",
    sourceType: "remote",
    sourceLocation: "https://github.com/org/private-repo.git",
    cachePath: "/cache/private-repo.git",
    defaultBranch: "main",
    hasToken: false,
    lastSyncedAt: null,
    lastError: "git error: Authentication failed",
    createdAt: 1700000000,
    ...overrides,
  };
}

describe("Sidebar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.updateRemoteToken).mockResolvedValue(undefined);
    vi.mocked(api.openRepoLocation).mockResolvedValue("/cache/private-repo.git");
    vi.mocked(api.syncRepo).mockResolvedValue(undefined);
    vi.mocked(api.cancelSync).mockResolvedValue(undefined);
    useAppStore.setState({
      repos: [],
      selectedRepoIds: [],
      workspaces: [],
      aliases: null,
      syncProgress: {},
      toast: null,
    });
  });

  it("renders inline masked password input for PAT recovery without calling window.prompt", async () => {
    const promptSpy = vi.spyOn(window, "prompt").mockImplementation(() => "should-not-be-called");
    try {
      useAppStore.setState({
        repos: [makeRemoteRepo()],
        selectedRepoIds: [7],
      });

      render(
        <Sidebar
          onOpenAddRemote={vi.fn()}
          onOpenAliases={vi.fn()}
          onOpenNoise={vi.fn()}
          onOpenSettings={vi.fn()}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: "Token" }));
      expect(promptSpy).not.toHaveBeenCalled();

      const input = screen.getByLabelText("Personal Access Token for private-repo") as HTMLInputElement;
      expect(input.type).toBe("password");

      fireEvent.change(input, { target: { value: "  ghp_new_secret_token  " } });
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Save" }));
        await Promise.resolve();
      });

      expect(promptSpy).not.toHaveBeenCalled();
      expect(api.updateRemoteToken).toHaveBeenCalledWith(7, "ghp_new_secret_token");
      expect(api.syncRepo).toHaveBeenCalledWith(7);
      expect(screen.queryByLabelText("Personal Access Token for private-repo")).toBeNull();
    } finally {
      promptSpy.mockRestore();
    }
  });

  it("cancels inline PAT editor without updating token", () => {
    useAppStore.setState({
      repos: [makeRemoteRepo()],
      selectedRepoIds: [7],
    });

    render(
      <Sidebar
        onOpenAddRemote={vi.fn()}
        onOpenAliases={vi.fn()}
        onOpenNoise={vi.fn()}
        onOpenSettings={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Token" }));
    const input = screen.getByLabelText("Personal Access Token for private-repo") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "ghp_partial" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByLabelText("Personal Access Token for private-repo")).toBeNull();
    expect(api.updateRemoteToken).not.toHaveBeenCalled();
    expect(api.syncRepo).not.toHaveBeenCalled();
  });

  it("keeps cancel sync button visible when repository is busy", () => {
    useAppStore.setState({
      repos: [makeRemoteRepo({ lastError: "" })],
      selectedRepoIds: [7],
      syncProgress: {
        7: {
          repoId: 7,
          stage: "indexing",
          processedCommits: 10,
          message: "Indexing main (10 commits)...",
        },
      },
    });

    render(
      <Sidebar
        onOpenAddRemote={vi.fn()}
        onOpenAliases={vi.fn()}
        onOpenNoise={vi.fn()}
        onOpenSettings={vi.fn()}
      />
    );

    const cancelButton = screen.getByTitle("Cancel sync");
    const actionContainer = cancelButton.parentElement;
    expect(actionContainer?.className).toContain("opacity-100");
    expect(actionContainer?.className).not.toContain("opacity-0");

    fireEvent.click(cancelButton);
    expect(api.cancelSync).toHaveBeenCalledWith(7);
  });

  it("shows commits-only label and reveals repository location on click", async () => {
    useAppStore.setState({
      repos: [makeRemoteRepo({ cloneMode: "commits_only", lastError: "" })],
      selectedRepoIds: [7],
    });

    render(
      <Sidebar
        onOpenAddRemote={vi.fn()}
        onOpenAliases={vi.fn()}
        onOpenNoise={vi.fn()}
        onOpenSettings={vi.fn()}
      />
    );

    expect(screen.getByText(/Remote \(commits\)/)).toBeTruthy();

    const revealBtn = screen.getByTitle(/Show cache on disk/);
    await act(async () => {
      fireEvent.click(revealBtn);
      await Promise.resolve();
    });

    expect(api.openRepoLocation).toHaveBeenCalledWith(7);
  });
});

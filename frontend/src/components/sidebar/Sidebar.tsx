import { useCallback, useEffect, useMemo, useRef, useState, memo } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  ChevronDown,
  ChevronRight,
  FolderOpen,
  FolderPlus,
  Globe,
  RefreshCw,
  Search,
  Trash2,
  Users,
  Filter,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  XCircle,
  Layers,
  Pencil,
  Wand2,
  UserPlus,
  Star,
} from "lucide-react";
import { api } from "../../api/client";
import type { RepoGroup, Repository } from "../../api/types";
import { useT } from "../../i18n";
import { useAppStore } from "../../store/useAppStore";
import { formatRelativeSync, getInitials } from "../../utils/format";
import { RepoOwnerIcon } from "../common/AuthorAvatar";

const MIME_REPO = "application/x-gcc-repo";
const MIME_GROUP = "application/x-gcc-group";

type DragPayload =
  | { kind: "repo"; id: number }
  | { kind: "group"; id: number };

type DropEdge = "before" | "after";

function computeDropEdge(clientY: number, el: HTMLElement): DropEdge {
  const rect = el.getBoundingClientRect();
  if (rect.height <= 0) return "after";
  return clientY < rect.top + rect.height / 2 ? "before" : "after";
}

function insertRelative(ids: number[], draggedId: number, targetId: number, edge: DropEdge): number[] {
  const without = ids.filter((id) => id !== draggedId);
  const idx = without.indexOf(targetId);
  if (idx === -1) return [...without, draggedId];
  const insertAt = edge === "before" ? idx : idx + 1;
  without.splice(insertAt, 0, draggedId);
  return without;
}

interface SidebarProps {
  onOpenAddRemote: () => void;
  onOpenAddProfile?: () => void;
  onOpenAliases: () => void;
  onOpenNoise: () => void;
  onOpenSettings: () => void;
  onOpenSupport?: () => void;
}

export const Sidebar = memo(function Sidebar({
  onOpenAddRemote,
  onOpenAddProfile,
  onOpenAliases,
  onOpenNoise,
  onOpenSettings,
  onOpenSupport,
}: SidebarProps) {
  const t = useT();
  const [collapsed, setCollapsed] = useState(() => typeof window !== "undefined" && window.innerWidth < 760);
  const [wsName, setWsName] = useState("");
  const [editingTokenRepoId, setEditingTokenRepoId] = useState<number | null>(null);
  const [tokenDraft, setTokenDraft] = useState("");
  const [savingToken, setSavingToken] = useState(false);

  // Create group inline form state
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [includeSelectedInGroup, setIncludeSelectedInGroup] = useState(false);

  // Rename group inline state
  const [renamingGroupId, setRenamingGroupId] = useState<number | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  // Combine unified profile inline state
  const [combiningProfiles, setCombiningProfiles] = useState(false);
  const [unifiedNameDraft, setUnifiedNameDraft] = useState("");

  // Drag & drop state
  const dragRef = useRef<DragPayload | null>(null);
  const [draggingId, setDraggingId] = useState<DragPayload | null>(null);
  const [repoDropTarget, setRepoDropTarget] = useState<{ repoId: number; edge: DropEdge } | null>(null);
  const [groupDropHighlightId, setGroupDropHighlightId] = useState<number | null>(null);
  const [groupReorderTarget, setGroupReorderTarget] = useState<{ groupId: number; edge: DropEdge } | null>(null);
  const [ungroupedHighlight, setUngroupedHighlight] = useState(false);

  const [contextMenu, setContextMenu] = useState<
    | { kind: "repo"; repoId: number; x: number; y: number }
    | { kind: "group"; groupId: number; x: number; y: number }
    | null
  >(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const menuOpenerRef = useRef<HTMLElement | null>(null);

  // The menu is opened by right-click or by the ContextMenu / Shift+F10 keys.
  // Either way remember what had focus so Escape and Tab can give it back.
  const openContextMenu = useCallback(
    (
      menu: { kind: "repo"; repoId: number; x: number; y: number } | { kind: "group"; groupId: number; x: number; y: number },
      opener: Element
    ) => {
      menuOpenerRef.current = opener.contains(document.activeElement)
        ? (document.activeElement as HTMLElement)
        : (opener as HTMLElement);
      setContextMenu(menu);
    },
    []
  );

  const closeContextMenu = useCallback((restoreFocus: boolean) => {
    setContextMenu(null);
    if (restoreFocus) menuOpenerRef.current?.focus?.();
  }, []);

  useEffect(() => {
    if (!contextMenu) return;
    const items = () =>
      menuRef.current ? Array.from(menuRef.current.querySelectorAll<HTMLElement>('[role="menuitem"]')) : [];
    items()[0]?.focus();
    const close = (e: Event) => {
      if (e.target instanceof Element && e.target.closest("[data-sidebar-menu]")) return;
      closeContextMenu(false);
    };
    const onBlur = () => closeContextMenu(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" || e.key === "Tab") {
        e.preventDefault();
        closeContextMenu(true);
        return;
      }
      const list = items();
      if (list.length === 0) return;
      const idx = list.indexOf(document.activeElement as HTMLElement);
      let next = -1;
      if (e.key === "ArrowDown") next = (idx + 1) % list.length;
      else if (e.key === "ArrowUp") next = (idx - 1 + list.length) % list.length;
      else if (e.key === "Home") next = 0;
      else if (e.key === "End") next = list.length - 1;
      if (next < 0) return;
      e.preventDefault();
      list[next].focus();
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onBlur);
    };
  }, [contextMenu, closeContextMenu]);

  // Sidebar repo search & quick filter state
  const [repoSearch, setRepoSearch] = useState("");
  const [repoQuickFilter, setRepoQuickFilter] = useState<"all" | "local" | "remote" | "errors">("all");

  const {
    repos,
    repoGroups,
    selectedRepoIds,
    profiles,
    selectedProfileIds,
    unifiedProfiles,
    activeUnifiedProfileId,
    viewMode,
    syncingProfileIds,
    workspaces,
    aliases,
    avatarsOnlineEnabled,
    syncProgress,
    selectOnlyRepo,
    toggleRepoSelection,
    toggleGroupSelection,
    selectWorkspace,
    createRepoGroup,
    updateRepoGroup,
    deleteRepoGroup,
    reorderRepoGroups,
    moveRepos,
    autoGroupReposByOwner,
    syncGitHubProfile,
    removeGitHubProfile,
    setSelfGitHubProfile,
    selectOnlyProfile,
    toggleProfileSelection,
    createUnifiedProfile,
    deleteUnifiedProfile,
    selectUnifiedProfile,
    refreshRepos,
    refreshDashboard,
    setToast,
  } = useAppStore(
    useShallow((s) => ({
      repos: s.repos,
      repoGroups: s.repoGroups,
      selectedRepoIds: s.selectedRepoIds,
      profiles: s.profiles,
      selectedProfileIds: s.selectedProfileIds,
      unifiedProfiles: s.unifiedProfiles,
      activeUnifiedProfileId: s.activeUnifiedProfileId,
      viewMode: s.viewMode,
      syncingProfileIds: s.syncingProfileIds,
      workspaces: s.workspaces,
      aliases: s.aliases,
      avatarsOnlineEnabled: s.settings.avatarsOnlineEnabled,
      syncProgress: s.syncProgress,
      selectOnlyRepo: s.selectOnlyRepo,
      toggleRepoSelection: s.toggleRepoSelection,
      toggleGroupSelection: s.toggleGroupSelection,
      selectWorkspace: s.selectWorkspace,
      createRepoGroup: s.createRepoGroup,
      updateRepoGroup: s.updateRepoGroup,
      deleteRepoGroup: s.deleteRepoGroup,
      reorderRepoGroups: s.reorderRepoGroups,
      moveRepos: s.moveRepos,
      autoGroupReposByOwner: s.autoGroupReposByOwner,
      syncGitHubProfile: s.syncGitHubProfile,
      removeGitHubProfile: s.removeGitHubProfile,
      setSelfGitHubProfile: s.setSelfGitHubProfile,
      selectOnlyProfile: s.selectOnlyProfile,
      toggleProfileSelection: s.toggleProfileSelection,
      createUnifiedProfile: s.createUnifiedProfile,
      deleteUnifiedProfile: s.deleteUnifiedProfile,
      selectUnifiedProfile: s.selectUnifiedProfile,
      refreshRepos: s.refreshRepos,
      refreshDashboard: s.refreshDashboard,
      setToast: s.setToast,
    }))
  );

  useEffect(() => {
    // A resize listener fired on every frame of a drag-resize; matchMedia only
    // notifies when the breakpoint is actually crossed.
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 759px)");
    const onBreakpoint = (e: MediaQueryListEvent) => {
      if (e.matches) setCollapsed(true);
    };
    mq.addEventListener("change", onBreakpoint);
    return () => mq.removeEventListener("change", onBreakpoint);
  }, []);

  const clearDragState = () => {
    dragRef.current = null;
    setDraggingId(null);
    setRepoDropTarget(null);
    setGroupDropHighlightId(null);
    setGroupReorderTarget(null);
    setUngroupedHighlight(false);
  };

  const readDragPayload = (dt: DataTransfer | null): DragPayload | null => {
    if (dragRef.current) return dragRef.current;
    if (!dt) return null;
    const rawGroup = dt.getData(MIME_GROUP);
    if (rawGroup) {
      const id = Number(rawGroup);
      if (!Number.isNaN(id)) return { kind: "group", id };
    }
    const rawRepo = dt.getData(MIME_REPO);
    if (rawRepo) {
      const id = Number(rawRepo);
      if (!Number.isNaN(id)) return { kind: "repo", id };
    }
    return null;
  };

  const handleAddLocal = async () => {
    try {
      const dir = await api.pickLocalDirectory();
      if (!dir) return;
      const added = await api.addLocalRepo(dir, "");
      await refreshRepos();
      useAppStore.getState().selectOnlyRepo(added.id);
      void api.syncRepo(added.id).catch((err) => setToast(String(err)));
    } catch (err) {
      setToast(String(err));
    }
  };

  const handleSaveWorkspace = async () => {
    if (!wsName.trim() || selectedRepoIds.length === 0) return;
    try {
      await api.saveWorkspace({ id: 0, name: wsName.trim(), repoIds: selectedRepoIds });
      setWsName("");
      await refreshRepos();
    } catch (err) {
      setToast(String(err));
    }
  };

  const handleRemoveRepo = async (repoId: number) => {
    if (editingTokenRepoId === repoId) {
      setEditingTokenRepoId(null);
      setTokenDraft("");
    }
    try {
      await api.removeRepo(repoId);
      await refreshRepos();
      await refreshDashboard();
    } catch (err) {
      setToast(String(err));
    }
  };

  const handleRevealRepo = async (repoId: number) => {
    try {
      await api.openRepoLocation(repoId);
    } catch (err) {
      setToast(String(err));
    }
  };

  const handleSaveToken = async (repoId: number) => {
    setSavingToken(true);
    try {
      await api.updateRemoteToken(repoId, tokenDraft.trim());
      setEditingTokenRepoId(null);
      setTokenDraft("");
      void api.syncRepo(repoId).catch((err) => setToast(String(err)));
    } catch (err) {
      setToast(String(err));
    } finally {
      setSavingToken(false);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newGroupName.trim();
    if (!trimmed) return;
    const memberIds = includeSelectedInGroup ? selectedRepoIds : [];
    const created = await createRepoGroup(trimmed, "", memberIds);
    if (created) {
      setNewGroupName("");
      setIncludeSelectedInGroup(false);
      setCreatingGroup(false);
    }
  };

  const handleCommitRename = async (group: RepoGroup) => {
    if (renamingGroupId !== group.id) return;
    const trimmed = renameDraft.trim();
    setRenamingGroupId(null);
    setRenameDraft("");
    if (!trimmed || trimmed === group.name) return;
    await updateRepoGroup(group.id, { name: trimmed });
  };

  const handleCombineProfiles = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = unifiedNameDraft.trim();
    if (!trimmed || selectedProfileIds.length < 2) return;
    const created = await createUnifiedProfile(trimmed, selectedProfileIds);
    if (created) {
      setUnifiedNameDraft("");
      setCombiningProfiles(false);
    }
  };

  /*
    Filtering, grouping and sorting the repo tree used to run on every render —
    and the sidebar re-renders whenever the store changes (sync progress,
    dashboard refresh, …). These derived structures only depend on the repos,
    the groups and the sidebar's own filter inputs.
  */
  const { showRepoSearch, sortedGroups, rawGroupCounts, reposByGroup, ungroupedRepos, canAutoGroup } = useMemo(() => {
      const searchEnabled = repos.length >= 4;
      const query = repoSearch.trim().toLowerCase();
      const visible = searchEnabled
        ? repos.filter((r) => {
            if (repoQuickFilter === "local" && r.sourceType !== "local") return false;
            if (repoQuickFilter === "remote" && r.sourceType !== "remote") return false;
            if (repoQuickFilter === "errors" && !r.lastError) return false;
            if (query) {
              const hay = `${r.name} ${r.ownerName ?? ""} ${r.sourceLocation}`.toLowerCase();
              if (!hay.includes(query)) return false;
            }
            return true;
          })
        : repos;

      const groups = [...repoGroups].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id);
      const ids = new Set(groups.map((g) => g.id));
      const counts = new Map<number, number>();
      for (const g of groups) {
        counts.set(g.id, 0);
      }
      for (const r of repos) {
        const gid = r.groupId ?? null;
        if (gid !== null && ids.has(gid)) {
          counts.set(gid, (counts.get(gid) ?? 0) + 1);
        }
      }
      const byGroup = new Map<number, Repository[]>();
      for (const g of groups) {
        byGroup.set(g.id, []);
      }
      const ungrouped: Repository[] = [];
      for (const r of visible) {
        const gid = r.groupId ?? null;
        if (gid !== null && ids.has(gid)) {
          byGroup.get(gid)!.push(r);
        } else {
          ungrouped.push(r);
        }
      }
      for (const list of byGroup.values()) {
        list.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id);
      }
      ungrouped.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id);

      return {
        showRepoSearch: searchEnabled,
        sortedGroups: groups,
        rawGroupCounts: counts,
        reposByGroup: byGroup,
        ungroupedRepos: ungrouped,
        canAutoGroup: ungrouped.some((r) => Boolean(r.ownerName && r.ownerName.trim())),
      };
    }, [repos, repoGroups, repoSearch, repoQuickFilter]);

  const renderRepoRow = (r: Repository, containerGroupId: number | null, containerRepos: Repository[]) => {
    const checked = selectedRepoIds.includes(r.id);
    const prog = syncProgress[r.id];
    const busy = prog && ["cloning", "fetching", "indexing"].includes(prog.stage);
    const isDragging = draggingId?.kind === "repo" && draggingId.id === r.id;
    const dropEdge = repoDropTarget?.repoId === r.id ? repoDropTarget.edge : null;

    return (
      <div
        key={r.id}
        data-testid={`repo-row-${r.id}`}
        onContextMenu={(e) => {
          e.preventDefault();
          openContextMenu({ kind: "repo", repoId: r.id, x: e.clientX, y: e.clientY }, e.currentTarget);
        }}
        onKeyDown={(e) => {
          if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
          e.preventDefault();
          const rect = e.currentTarget.getBoundingClientRect();
          openContextMenu({ kind: "repo", repoId: r.id, x: rect.left + 24, y: rect.bottom - 4 }, e.currentTarget);
        }}
        draggable
        onDragStart={(e) => {
          e.stopPropagation();
          dragRef.current = { kind: "repo", id: r.id };
          setDraggingId({ kind: "repo", id: r.id });
          e.dataTransfer?.setData(MIME_REPO, String(r.id));
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = "move";
          }
        }}
        onDragEnd={clearDragState}
        onDragOver={(e) => {
          const payload = readDragPayload(e.dataTransfer);
          if (!payload || payload.kind !== "repo" || payload.id === r.id) return;
          e.preventDefault();
          e.stopPropagation();
          if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
          const edge = computeDropEdge(e.clientY, e.currentTarget);
          setRepoDropTarget({ repoId: r.id, edge });
          setGroupDropHighlightId(null);
          setUngroupedHighlight(false);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null) && repoDropTarget?.repoId === r.id) {
            setRepoDropTarget(null);
          }
        }}
        onDrop={(e) => {
          const payload = readDragPayload(e.dataTransfer);
          if (!payload || payload.kind !== "repo" || payload.id === r.id) return;
          e.preventDefault();
          e.stopPropagation();
          const edge = computeDropEdge(e.clientY, e.currentTarget);
          const nextOrder = insertRelative(
            containerRepos.map((item) => item.id),
            payload.id,
            r.id,
            edge
          );
          clearDragState();
          void moveRepos(containerGroupId, nextOrder);
        }}
        className={`relative group rounded-md pl-1 pr-1 py-1 ${
          checked ? "bg-[var(--accent-solid)]/15" : "hover:bg-[var(--bg-elevated)]"
        } ${isDragging ? "opacity-50" : ""}`}
      >
        {dropEdge === "before" && (
          <div className="pointer-events-none absolute -top-0.5 left-1 right-1 h-0.5 bg-[var(--accent)] rounded-full" />
        )}
        {dropEdge ==="after" && (
          <div className="pointer-events-none absolute -bottom-0.5 left-1 right-1 h-0.5 bg-[var(--accent)] rounded-full" />
        )}
        <div className="flex items-center gap-2">
          <label className="flex items-center justify-center min-w-6 min-h-7 shrink-0 cursor-pointer">
            <input
              type="checkbox"
              checked={checked}
              onChange={() => toggleRepoSelection(r.id)}
              className="accent-[var(--accent-solid)] rounded"
            />
          </label>
          <button
            type="button"
            onClick={() => selectOnlyRepo(r.id)}
            className="min-h-7 text-xs rounded-md min-w-0 flex-1 flex items-center gap-2 text-left cursor-pointer px-2"
          >
            <RepoOwnerIcon
              ownerName={r.ownerName}
              ownerAvatarUrl={r.ownerAvatarUrl}
              onlineEnabled={avatarsOnlineEnabled}
            />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium truncate" title={r.ownerName ? `${r.ownerName}/${r.name}` : r.name}>
                {r.name}
              </div>
              <div className="text-2xs text-[var(--text-muted)] truncate">
                {r.ownerName ? `${r.ownerName} • ` :""}
                {r.sourceType ==="remote" ? (r.cloneMode ==="commits_only" ? t("remoteCommitsLabel") : t("remote")) : t("local")} •{" "}
                {formatRelativeSync(r.lastSyncedAt, t("neverSynced"))}
              </div>
            </div>
          </button>
          {/* Overlay, not a flex sibling: while hidden these buttons used to
              reserve ~60px and truncate every repository name. */}
          <div
            className={`absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5 rounded-md bg-[var(--bg-surface)] group-hover:bg-[var(--bg-elevated)] group-focus-within:bg-[var(--bg-elevated)] ${
              busy ?"opacity-100" :"opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
            }`}
          >
            <button
              onClick={() => void handleRevealRepo(r.id)}
              title={r.sourceType === "remote" ? `${t("sidebarRevealCache")} (${r.cachePath})` : `${t("sidebarRevealFolder")} (${r.cachePath})`}
              className="min-h-7 min-w-7 p-0 text-xs rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center justify-center"
            >
              <FolderOpen className="w-3.5 h-3.5" />
            </button>
            {busy ? (
              <button
                onClick={() => void api.cancelSync(r.id).catch((err) => setToast(String(err)))}
                title={t("cancelSync")}
                className="min-h-7 px-2 text-xs rounded-md text-[var(--stat-del)]"
              >
                <XCircle className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                onClick={() => void api.syncRepo(r.id).catch((err) => setToast(String(err)))}
                title={t("sync")}
                className="min-h-7 min-w-7 p-0 text-xs rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center justify-center"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={() => void handleRemoveRepo(r.id)}
              title={r.sourceType ==="remote" ? t("removeRepoCache") : t("removeRepoList")}
              className="min-h-7 min-w-7 p-0 text-xs rounded-md text-[var(--text-muted)] hover:text-[var(--stat-del)] inline-flex items-center justify-center"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        {busy && (
          <div className="mt-1 text-2xs text-[var(--accent)] truncate">{prog.message}</div>
        )}
        {r.lastError && !busy && (
          <div className="mt-1 space-y-1">
            <div className="flex items-center justify-between gap-1 text-2xs text-[var(--stat-del)]">
              <span className="truncate" title={r.lastError}>{r.lastError}</span>
              {r.sourceType ==="remote" && editingTokenRepoId !== r.id && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingTokenRepoId(r.id);
                    setTokenDraft("");
                  }}
                  className="min-h-7 px-2 text-xs rounded-md shrink-0 underline text-[var(--accent)]"
                >
                  {t("tokenBtn")}
                </button>
              )}
            </div>
            {r.sourceType ==="remote" && editingTokenRepoId === r.id && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSaveToken(r.id);
                }}
                className="flex items-center gap-1"
              >
                <input
                  type="password"
                  value={tokenDraft}
                  onChange={(e) => setTokenDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      setEditingTokenRepoId(null);
                      setTokenDraft("");
                    }
                  }}
                  placeholder={t("patBlankToClear")}
                  aria-label={t("patTokenFor").replace("{name}", r.name)}
                  autoFocus
                  className="min-h-8 px-3 text-xs rounded-md min-w-0 flex-1 bg-[var(--bg-canvas)] border border-[var(--border-control)] text-[var(--text-primary)]"
                />
                <button
                  type="submit"
                  disabled={savingToken}
                  className="min-h-7 px-2 text-xs rounded-md shrink-0 bg-[var(--accent-solid)] text-[var(--accent-fg)] disabled:opacity-50"
                >
                  {t("save")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingTokenRepoId(null);
                    setTokenDraft("");
                  }}
                  className="min-h-7 min-w-7 p-0 text-xs rounded-md shrink-0 border border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center justify-center"
                >
                  {t("cancel")}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    );
  };

  if (collapsed) {
    return (
      <aside className="w-12 border-r border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col items-center py-3 gap-3 shrink-0">
        <button onClick={() => setCollapsed(false)} title={t("expandSidebar")} className="min-h-7 px-2 text-xs rounded-md hover:bg-[var(--bg-elevated)]">
          <PanelLeftOpen className="w-4 h-4" />
        </button>
        <button onClick={handleAddLocal} title={t("addLocalRepo")} className="min-h-7 px-2 text-xs rounded-md hover:bg-[var(--bg-elevated)]">
          <FolderPlus className="w-4 h-4" />
        </button>
        <button onClick={onOpenAddRemote} title={t("addRemoteUrl")} className="min-h-7 px-2 text-xs rounded-md hover:bg-[var(--bg-elevated)]">
          <Globe className="w-4 h-4" />
        </button>
        {onOpenSupport && (
          <button
            onClick={onOpenSupport}
            title={t("supportStar")}
            aria-label={t("supportStar")}
            className="min-h-7 px-2 text-xs rounded-md mt-auto text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <Star className="w-4 h-4" />
          </button>
        )}
      </aside>
    );
  }

  const suggestionCount = aliases?.suggestions?.length ?? 0;

  return (
    <aside className="w-60 lg:w-72 border-r border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col shrink-0">
      <div className="px-3 py-2 border-b border-[var(--border-default)] flex items-center justify-between">
        <span className="font-semibold text-xs tracking-tight">GitCheckCommits</span>
        <button onClick={() => setCollapsed(true)} className="min-h-7 min-w-7 p-0 text-xs rounded-md inline-flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]">
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      <div className="px-3 py-2 flex gap-2 border-b border-[var(--border-default)]">
        <button
          onClick={handleAddLocal}
          className="min-h-7 text-xs rounded-md min-w-0 flex-1 flex items-center justify-center gap-1 font-medium border border-[var(--border-default)] bg-[var(--bg-elevated)] hover:border-[var(--text-muted)] whitespace-nowrap px-2"
        >
          <FolderPlus className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{t("local")}</span>
        </button>
        <button
          onClick={onOpenAddRemote}
          className="min-h-7 text-xs rounded-md min-w-0 flex-1 flex items-center justify-center gap-1 font-medium border border-[var(--border-default)] bg-[var(--bg-elevated)] hover:border-[var(--text-muted)] whitespace-nowrap px-2"
        >
          <Globe className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{t("remote")}</span>
        </button>
      </div>

      {workspaces.length > 0 && (
        <div className="px-3 py-2 border-b border-[var(--border-default)]">
          <div className="text-2xs  text-[var(--text-muted)] mb-1 flex items-center gap-1">
            <Layers className="w-3 h-3" /> {t("workspaces")}
          </div>
          <div className="flex flex-wrap gap-1">
            {workspaces.map((ws) => (
              <span
                key={ws.id}
                className="inline-flex items-center gap-1 text-xs pl-2 pr-0.5 py-0.5 rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-canvas)]"
              >
                <button onClick={() => selectWorkspace(ws)}>
                  {ws.name} ({ws.repoIds.length})
                </button>
                <button
                  onClick={async (e) => {
                    e.stopPropagation();
                    try {
                      await api.deleteWorkspace(ws.id);
                      await refreshRepos();
                    } catch (err) {
                      setToast(String(err));
                    }
                  }}
                  title={t("deleteWorkspace")}
                  className="min-h-7 min-w-7 p-0 text-xs rounded-md text-[var(--text-muted)] hover:text-[var(--stat-del)] inline-flex items-center justify-center"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      <nav aria-label={t("sidebarLabel")} className="flex-1 overflow-y-auto px-1.5 py-1.5 space-y-0.5">
        <div className="px-1 text-2xs  text-[var(--text-muted)] flex items-center justify-between gap-1">
          <span className="truncate">{t("repositories")} ({repos.length})</span>
          <div className="flex items-center gap-1 shrink-0">
            {canAutoGroup && (
              <button
                type="button"
                onClick={() => void autoGroupReposByOwner()}
                title={t("autoGroup")}
                aria-label={t("autoGroup")}
                className="min-h-7 min-w-7 p-0 text-xs rounded-md inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              >
                <Wand2 className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setCreatingGroup((v) => !v);
                setNewGroupName("");
                setIncludeSelectedInGroup(false);
              }}
              title={t("newGroup")}
              aria-label={t("newGroup")}
              className="min-h-7 min-w-7 p-0 text-xs rounded-md inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              <FolderPlus className="w-3 h-3" />
            </button>
            {selectedRepoIds.length > 0 && (
              <button
                type="button"
                onClick={() => void api.syncRepos(selectedRepoIds).catch((err) => setToast(String(err)))}
                title={t("sync")}
                aria-label={t("sync")}
                className="min-h-7 min-w-7 p-0 text-xs rounded-md inline-flex items-center justify-center text-[var(--accent)] hover:bg-[var(--bg-elevated)]"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {showRepoSearch && (
          <div className="px-1 py-1 space-y-1">
            <div className="relative">
              <Search className="w-3 h-3 text-[var(--text-muted)] absolute left-2 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={repoSearch}
                onChange={(e) => setRepoSearch(e.target.value)}
                placeholder={t("searchReposPlaceholder")}
                aria-label={t("searchReposAria")}
                className="min-h-8 text-xs rounded-md w-full pl-6 pr-2 bg-[var(--bg-canvas)] border border-[var(--border-control)] text-[var(--text-primary)]"
              />
            </div>
            {/*
              Chips size to their label and wrap: with a fixed 4-column grid the
              Russian labels ("Локальный", "Удалённый") were clipped mid-word.
            */}
            <div className="flex flex-wrap gap-1">
              {(["all","local","remote","errors"] as const).map((chip) => {
                const active = repoQuickFilter === chip;
                const label =
                  chip === "all" ? t("all") : chip === "local" ? t("local") : chip === "remote" ? t("remote") : t("errorsFilter");
                return (
                  <button
                    key={chip}
                    type="button"
                    title={label}
                    onClick={() => setRepoQuickFilter(chip)}
                    className={`min-h-7 px-2 text-xs rounded-md whitespace-nowrap cursor-pointer transition-colors inline-flex items-center ${
                      active
                        ?"bg-[var(--accent-solid)]/20 text-[var(--accent)] font-medium"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {creatingGroup && (
          <form onSubmit={(e) => void handleCreateGroup(e)} className="px-1 py-1 space-y-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)]/60">
            <input
              type="text"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setCreatingGroup(false);
                  setNewGroupName("");
                }
              }}
              placeholder={t("groupNamePlaceholder")}
              autoFocus
              className="min-h-8 px-3 text-xs rounded-md w-full bg-[var(--bg-canvas)] border border-[var(--border-control)] text-[var(--text-primary)]"
            />
            {selectedRepoIds.length > 0 && (
              <label className="flex items-center gap-1 text-2xs text-[var(--text-muted)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSelectedInGroup}
                  onChange={(e) => setIncludeSelectedInGroup(e.target.checked)}
                  className="accent-[var(--accent-solid)] rounded"
                />
                {t("includeSelected")} ({selectedRepoIds.length})
              </label>
            )}
            <div className="flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => {
                  setCreatingGroup(false);
                  setNewGroupName("");
                }}
                className="min-h-7 min-w-7 p-0 text-xs rounded-md border border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center justify-center"
              >
                {t("cancel")}
              </button>
              <button
                type="submit"
                disabled={!newGroupName.trim()}
                className="min-h-7 px-2 text-xs rounded-md bg-[var(--accent-solid)] text-[var(--accent-fg)] disabled:opacity-50"
              >
                {t("create")}
              </button>
            </div>
          </form>
        )}

        {sortedGroups.map((g) => {
          const memberRepos = reposByGroup.get(g.id) ?? [];
          const memberIds = memberRepos.map((r) => r.id);
          const selectedCount = memberIds.filter((id) => selectedRepoIds.includes(id)).length;
          const allSelected = memberIds.length > 0 && selectedCount === memberIds.length;
          const someSelected = selectedCount > 0 && !allSelected;
          const isGroupDropHighlighted = groupDropHighlightId === g.id;
          const reorderEdge = groupReorderTarget?.groupId === g.id ? groupReorderTarget.edge : null;

          return (
            <div
              key={g.id}
              data-testid={`group-body-${g.id}`}
              onDragOver={(e) => {
                const payload = readDragPayload(e.dataTransfer);
                if (!payload || payload.kind !== "repo") return;
                e.preventDefault();
                if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
                setGroupDropHighlightId(g.id);
                setUngroupedHighlight(false);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null) && groupDropHighlightId === g.id) {
                  setGroupDropHighlightId(null);
                }
              }}
              onDrop={(e) => {
                const payload = readDragPayload(e.dataTransfer);
                if (!payload || payload.kind !== "repo") return;
                e.preventDefault();
                e.stopPropagation();
                const nextOrder = [...memberIds.filter((id) => id !== payload.id), payload.id];
                clearDragState();
                void moveRepos(g.id, nextOrder);
              }}
              className={`rounded-md border ${
                isGroupDropHighlighted ?"border-[var(--accent)]" :"border-transparent"
              }`}
            >
              <div
                data-testid={`group-header-${g.id}`}
                onContextMenu={(e) => {
                  e.preventDefault();
                  openContextMenu({ kind: "group", groupId: g.id, x: e.clientX, y: e.clientY }, e.currentTarget);
                }}
                onKeyDown={(e) => {
                  if (e.key !== "ContextMenu" && !(e.shiftKey && e.key === "F10")) return;
                  e.preventDefault();
                  const rect = e.currentTarget.getBoundingClientRect();
                  openContextMenu({ kind: "group", groupId: g.id, x: rect.left + 24, y: rect.bottom - 4 }, e.currentTarget);
                }}
                draggable={renamingGroupId !== g.id}
                onDragStart={(e) => {
                  dragRef.current = { kind: "group", id: g.id };
                  setDraggingId({ kind: "group", id: g.id });
                  e.dataTransfer?.setData(MIME_GROUP, String(g.id));
                  if (e.dataTransfer) {
                    e.dataTransfer.effectAllowed = "move";
                  }
                }}
                onDragEnd={clearDragState}
                onDragOver={(e) => {
                  const payload = readDragPayload(e.dataTransfer);
                  if (!payload) return;
                  if (payload.kind === "repo") {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
                    setGroupDropHighlightId(g.id);
                    setGroupReorderTarget(null);
                    setRepoDropTarget(null);
                  } else if (payload.kind === "group" && payload.id !== g.id) {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
                    const edge = computeDropEdge(e.clientY, e.currentTarget);
                    setGroupReorderTarget({ groupId: g.id, edge });
                    setGroupDropHighlightId(null);
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null) && groupReorderTarget?.groupId === g.id) {
                    setGroupReorderTarget(null);
                  }
                }}
                onDrop={(e) => {
                  const payload = readDragPayload(e.dataTransfer);
                  if (!payload) return;
                  e.preventDefault();
                  e.stopPropagation();
                  if (payload.kind === "repo") {
                    const nextOrder = [...memberIds.filter((id) => id !== payload.id), payload.id];
                    clearDragState();
                    void moveRepos(g.id, nextOrder);
                  } else if (payload.kind === "group" && payload.id !== g.id) {
                    const edge = computeDropEdge(e.clientY, e.currentTarget);
                    const nextGroupIds = insertRelative(
                      sortedGroups.map((item) => item.id),
                      payload.id,
                      g.id,
                      edge
                    );
                    clearDragState();
                    void reorderRepoGroups(nextGroupIds);
                  }
                }}
                className={`relative group flex items-center gap-1 pl-1 pr-1 py-1 rounded-md ${
                  isGroupDropHighlighted ? "bg-[var(--accent)]/10" : "hover:bg-[var(--bg-elevated)]"
                } ${draggingId?.kind === "group" && draggingId.id === g.id ? "opacity-50" : ""}`}
              >
                {reorderEdge === "before" && (
                  <div className="pointer-events-none absolute -top-0.5 left-1 right-1 h-0.5 bg-[var(--accent)] rounded-full" />
                )}
                {reorderEdge ==="after" && (
                  <div className="pointer-events-none absolute -bottom-0.5 left-1 right-1 h-0.5 bg-[var(--accent)] rounded-full" />
                )}
                <button
                  type="button"
                  onClick={() => void updateRepoGroup(g.id, { collapsed: !g.collapsed })}
                  aria-label={g.collapsed ? `Expand ${g.name}` : `Collapse ${g.name}`}
                  className="min-h-7 px-2 text-xs rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] shrink-0"
                >
                  {g.collapsed ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
                <input
                  type="checkbox"
                  aria-label={t("selectGroupLabel").replace("{name}", g.name)}
                  checked={allSelected}
                  ref={(el) => {
                    if (el) {
                      el.indeterminate = someSelected;
                    }
                  }}
                  onChange={() => toggleGroupSelection(g.id)}
                  className="accent-[var(--accent-solid)] rounded shrink-0"
                />
                {g.color && (
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: g.color }}
                  />
                )}
                {renamingGroupId === g.id ? (
                  <input
                    type="text"
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleCommitRename(g);
                      } else if (e.key === "Escape") {
                        setRenamingGroupId(null);
                        setRenameDraft("");
                      }
                    }}
                    onBlur={() => void handleCommitRename(g)}
                    autoFocus
                    className="min-h-8 px-3 text-xs rounded-md min-w-0 flex-1 bg-[var(--bg-canvas)] border border-[var(--border-control)] text-[var(--text-primary)]"
                  />
                ) : (
                  <div className="min-w-0 flex-1 flex items-center gap-1 text-xs font-medium">
                    <span className="truncate">{g.name}</span>
                    <span className="text-2xs text-[var(--text-muted)] shrink-0">({memberRepos.length})</span>
                  </div>
                )}
                {renamingGroupId !== g.id && (
                  <div className="absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-0.5 rounded-md bg-[var(--bg-surface)] group-hover:bg-[var(--bg-elevated)] group-focus-within:bg-[var(--bg-elevated)] opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
                    <button
                      type="button"
                      onClick={() => {
                        if (memberIds.length > 0) {
                          void api.syncRepos(memberIds).catch((err) => setToast(String(err)));
                        }
                      }}
                      title={t("syncGroup")}
                      className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] min-w-7 min-h-7 inline-flex items-center justify-center"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingGroupId(g.id);
                        setRenameDraft(g.name);
                      }}
                      title={t("renameGroup")}
                      className="min-h-7 min-w-7 p-0 text-xs rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center justify-center"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteRepoGroup(g.id)}
                      title={t("deleteGroup")}
                      className="min-h-7 min-w-7 p-0 text-xs rounded-md text-[var(--text-muted)] hover:text-[var(--stat-del)] inline-flex items-center justify-center"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              {!g.collapsed && memberRepos.length > 0 && (
                <div className="pl-1.5 space-y-0.5">
                  {memberRepos.map((r) => renderRepoRow(r, g.id, memberRepos))}
                </div>
              )}
              {!g.collapsed && (rawGroupCounts.get(g.id) ?? 0) === 0 && (
                <div className="mx-2 my-1 px-2 py-2 rounded border border-dashed border-[var(--border-default)] text-2xs text-center text-[var(--text-muted)]">
                  {t("dropRepoHere")}
                </div>
              )}
            </div>
          );
        })}

        {sortedGroups.length > 0 && (
          <div
            data-testid="ungrouped-drop-zone"
            onDragOver={(e) => {
              const payload = readDragPayload(e.dataTransfer);
              if (!payload || payload.kind !== "repo") return;
              e.preventDefault();
              if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
              setUngroupedHighlight(true);
              setGroupDropHighlightId(null);
            }}
            onDragLeave={() => setUngroupedHighlight(false)}
            onDrop={(e) => {
              const payload = readDragPayload(e.dataTransfer);
              if (!payload || payload.kind !== "repo") return;
              e.preventDefault();
              e.stopPropagation();
              const nextOrder = [...ungroupedRepos.map((r) => r.id).filter((id) => id !== payload.id), payload.id];
              clearDragState();
              void moveRepos(null, nextOrder);
            }}
            className={`px-1 pt-2 pb-0.5 text-2xs  text-[var(--text-muted)] rounded border ${
              ungroupedHighlight ?"border-[var(--accent)] bg-[var(--accent)]/10" :"border-transparent"
            }`}
          >
            {t("ungrouped")} ({ungroupedRepos.length})
          </div>
        )}

        <div className="space-y-0.5">
          {ungroupedRepos.map((r) => renderRepoRow(r, null, ungroupedRepos))}
        </div>

        {selectedRepoIds.length > 1 && (
          <div className="pt-2 px-1 flex gap-1">
            <input
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              placeholder={t("saveGroupAsPlaceholder")}
              className="min-h-8 px-3 text-xs rounded-md flex-1 bg-[var(--bg-canvas)] border border-[var(--border-control)]"
            />
            <button onClick={handleSaveWorkspace} className="min-h-7 px-2 text-xs rounded-md inline-flex items-center bg-[var(--accent-solid)] text-[var(--accent-fg)]">
              {t("save")}
            </button>
          </div>
        )}

        <div className="pt-3 mt-2 border-t border-[var(--border-default)] space-y-1">
          <div className="px-1 text-2xs  text-[var(--text-muted)] flex items-center justify-between gap-1">
            <span className="truncate">{t("profiles")} ({profiles.length})</span>
            <div className="flex items-center gap-1 shrink-0">
              {selectedProfileIds.length >= 2 && (
                <>
                  <span className="text-2xs font-semibold text-[var(--accent)]">
                    {t("compare")}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setCombiningProfiles((v) => !v);
                      if (!unifiedNameDraft) {
                        const first = profiles.find((p) => p.id === selectedProfileIds[0]);
                        setUnifiedNameDraft(first ? first.displayName || first.login : "");
                      }
                    }}
                    className="min-h-7 px-2 text-xs rounded-md font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    {t("combineProfiles")}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => onOpenAddProfile?.()}
                aria-label={t("addGitHubProfile")}
                title={t("addGitHubProfile")}
                className="min-h-7 min-w-7 p-0 text-xs rounded-md inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] cursor-pointer"
              >
                <UserPlus className="w-3 h-3" />
              </button>
            </div>
          </div>

          {combiningProfiles && selectedProfileIds.length >= 2 && (
            <form
              onSubmit={(e) => void handleCombineProfiles(e)}
              className="px-1 py-1 space-y-1 rounded-md border border-[var(--border-default)] bg-[var(--bg-canvas)]/60"
            >
              <input
                type="text"
                value={unifiedNameDraft}
                onChange={(e) => setUnifiedNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    setCombiningProfiles(false);
                    setUnifiedNameDraft("");
                  }
                }}
                placeholder={t("unifiedNamePlaceholder")}
                autoFocus
                className="min-h-8 px-3 text-xs rounded-md w-full bg-[var(--bg-canvas)] border border-[var(--border-control)] text-[var(--text-primary)]"
              />
              <div className="flex items-center justify-end gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setCombiningProfiles(false);
                    setUnifiedNameDraft("");
                  }}
                  className="min-h-7 min-w-7 p-0 text-xs rounded-md border border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center justify-center"
                >
                  {t("cancel")}
                </button>
                <button
                  type="submit"
                  disabled={!unifiedNameDraft.trim()}
                  className="min-h-7 px-2 text-xs rounded-md bg-[var(--accent-solid)] text-[var(--accent-fg)] disabled:opacity-50"
                >
                  {t("save")}
                </button>
              </div>
            </form>
          )}

          {unifiedProfiles.length > 0 && (
            <div className="space-y-0.5 pb-1 mb-1 border-b border-[var(--border-default)]/50">
              {unifiedProfiles.map((u) => {
                const isActive = viewMode ==="unified-profile" && activeUnifiedProfileId === u.id;
                const memberProfiles = u.memberIds
                  .map((id) => profiles.find((p) => p.id === id))
                  .filter((p): p is NonNullable<typeof p> => Boolean(p));
                const hasGH = memberProfiles.some((p) => p.provider !== "gitlab");
                const hasGL = memberProfiles.some((p) => p.provider === "gitlab");
                const badgeText = hasGH && hasGL ? "GH+GL" : t("unifiedBadge");
                return (
                  <div
                    key={u.id}
                    data-testid={`unified-profile-row-${u.id}`}
                    className={`group rounded-md pl-1 pr-1 py-1 ${
                      isActive ? "bg-[var(--accent-quiet)]" : "hover:bg-[var(--bg-elevated)]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => selectUnifiedProfile(u.id)}
                        className="min-h-7 text-xs rounded-md min-w-0 flex-1 flex items-center gap-2 text-left cursor-pointer px-2"
                      >
                        {u.avatarUrl ? (
                          <img
                            src={u.avatarUrl}
                            alt={u.displayName}
                            className="w-5 h-5 rounded-full object-cover border border-[var(--border-default)] shrink-0"
                          />
                        ) : (
                          <div className="w-5 h-5 rounded-full bg-[var(--accent-quiet)] text-[var(--text-primary)] flex items-center justify-center text-2xs font-semibold shrink-0">
                            {getInitials(u.displayName)}
                          </div>
                        )}
                        <span className="text-xs font-semibold truncate">{u.displayName}</span>
                        <span className="px-1 py-0.5 text-2xs font-bold rounded bg-[var(--accent-quiet)] text-[var(--text-primary)] shrink-0">
                          {badgeText}
                        </span>
                        <span className="text-2xs text-[var(--text-muted)] shrink-0">
                          ({u.memberIds.length})
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteUnifiedProfile(u.id)}
                        title={t("deleteUnified")}
                        aria-label={t("deleteUnified")}
                        className="min-h-7 px-2 text-xs rounded-md opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 text-[var(--text-muted)] hover:text-[var(--stat-del)] shrink-0"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {profiles.length === 0 && (
            <button
              type="button"
              onClick={() => onOpenAddProfile?.()}
              className="min-h-8 px-3 text-xs rounded-md w-full flex items-center justify-center gap-1 border border-dashed border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)]/40 transition-colors cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>{t("emptyProfileHint")}</span>
            </button>
          )}

          <div className="space-y-0.5">
            {profiles.map((p) => {
              const checked = selectedProfileIds.includes(p.id);
              const syncing = Boolean(syncingProfileIds[p.id]);
              return (
                <div
                  key={p.id}
                  data-testid={`profile-row-${p.id}`}
                  className={`group rounded-md pl-1 pr-1 py-1 ${
                    checked ? "bg-[var(--accent-solid)]/15" : "hover:bg-[var(--bg-elevated)]"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      aria-label={t("selectProfileLabel").replace("{login}", p.login)}
                      checked={checked}
                      onChange={() => toggleProfileSelection(p.id)}
                      className="accent-[var(--accent-solid)] rounded shrink-0"
                    />
                    <button
                      type="button"
                      onClick={() => selectOnlyProfile(p.id)}
                      className="min-h-7 text-xs rounded-md min-w-0 flex-1 flex items-center gap-2 text-left cursor-pointer px-2"
                    >
                      {p.avatarUrl ? (
                        <img
                          src={p.avatarUrl}
                          alt={p.login}
                          className="w-5 h-5 rounded-full object-cover border border-[var(--border-default)] shrink-0"
                        />
                      ) : (
                        <div className="w-5 h-5 rounded-full bg-[var(--accent-solid)]/20 text-[var(--accent)] flex items-center justify-center text-2xs font-semibold shrink-0">
                          {getInitials(p.displayName || p.login)}
                        </div>
                      )}
                      <span className="text-xs font-medium truncate">{p.login}</span>
                      {p.provider ==="gitlab" && (
                        <span className="px-1 py-0.5 text-2xs font-semibold  rounded bg-[var(--provider-gitlab)]/20 text-[var(--provider-gitlab)] border border-[var(--provider-gitlab)]/40 shrink-0">
                          GL
                        </span>
                      )}
                      {p.isSelf && (
                        <span className="px-1 py-0.5 text-2xs font-semibold  rounded bg-[var(--accent-solid)]/20 text-[var(--stat-add)] border border-[var(--accent-solid)]/50 shrink-0">
                          {t("me")}
                        </span>
                      )}
                    </button>
                    <div
                      className={`flex items-center gap-1 shrink-0 ${
                        syncing ?"opacity-100" :"opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void syncGitHubProfile(p.id)}
                        title={t("syncProfile")}
                        className="min-h-7 min-w-7 p-0 text-xs rounded-md text-[var(--text-muted)] hover:text-[var(--text-primary)] inline-flex items-center justify-center"
                      >
                        <RefreshCw className={`w-3 h-3 ${syncing ?"animate-spin" :""}`} />
                      </button>
                      {!p.isSelf && (
                        <button
                          type="button"
                          onClick={() => void setSelfGitHubProfile(p.id)}
                          title={t("setAsMyProfile")}
                          className="min-h-7 px-2 text-xs rounded-md text-[var(--text-muted)] hover:text-[var(--stat-warn)]"
                        >
                          <Star className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void removeGitHubProfile(p.id)}
                        title={t("removeProfile")}
                        className="min-h-7 min-w-7 p-0 text-xs rounded-md text-[var(--text-muted)] hover:text-[var(--stat-del)] inline-flex items-center justify-center"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  {p.lastError && (
                    <div className="mt-1 text-2xs text-[var(--stat-del)] truncate" title={p.lastError}>
                      {p.lastError}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </nav>

      {contextMenu && (() => {
        const menuRepos = contextMenu.kind === "repo" ? repos.find((r) => r.id === contextMenu.repoId) : undefined;
        const menuGroup = contextMenu.kind === "group" ? sortedGroups.find((g) => g.id === contextMenu.groupId) : undefined;
        if (!menuRepos && !menuGroup) return null;
        const maxX = typeof window !== "undefined" ? window.innerWidth - 190 : contextMenu.x;
        const maxY = typeof window !== "undefined" ? window.innerHeight - 180 : contextMenu.y;
        const left = Math.max(8, Math.min(contextMenu.x, maxX));
        const top = Math.max(8, Math.min(contextMenu.y, maxY));
        const itemClass = "w-full text-left px-3 py-1 text-xs hover:bg-[var(--bg-elevated)] flex items-center gap-2";
        const run = (action: () => void) => {
          closeContextMenu(true);
          action();
        };
        return (
          <div
            ref={menuRef}
            role="menu"
            aria-label={menuRepos ? menuRepos.name : menuGroup?.name}
            data-testid="sidebar-context-menu"
            data-sidebar-menu
            tabIndex={-1}
            onPointerDown={(e) => e.stopPropagation()}
            className="fixed z-50 w-44 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-lg py-1"
            style={{ left, top }}
          >
            {menuRepos && (
              <>
                <button type="button" role="menuitem" className={itemClass} onClick={() => run(() => selectOnlyRepo(menuRepos.id))}>
                  {t("viewDetails")}
                </button>
                <button type="button" role="menuitem" className={itemClass} onClick={() => run(() => void api.syncRepo(menuRepos.id).catch((err) => setToast(String(err))))}>
                  {t("sync")}
                </button>
                <button type="button" role="menuitem" className={itemClass} onClick={() => run(() => void handleRevealRepo(menuRepos.id))}>
                  {t("openLocation")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={itemClass +" text-[var(--stat-del)]"}
                  onClick={() => run(() => void handleRemoveRepo(menuRepos.id))}
                >
                  {t("remove")}
                </button>
              </>
            )}
            {menuGroup && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className={itemClass}
                  onClick={() =>
                    run(() => {
                      const ids = repos.filter((r) => r.groupId === menuGroup.id).map((r) => r.id);
                      if (ids.length > 0) void api.syncRepos(ids).catch((err) => setToast(String(err)));
                    })
                  }
                >
                  {t("syncGroup")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={itemClass}
                  onClick={() =>
                    run(() => {
                      setRenamingGroupId(menuGroup.id);
                      setRenameDraft(menuGroup.name);
                    })
                  }
                >
                  {t("renameGroup")}
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className={itemClass +" text-[var(--stat-del)]"}
                  onClick={() => run(() => void deleteRepoGroup(menuGroup.id))}
                >
                  {t("deleteGroup")}
                </button>
              </>
            )}
          </div>
        );
      })()}

      <div className="p-2 border-t border-[var(--border-default)] space-y-1 text-xs">
        <button onClick={onOpenAliases} className="min-h-7 px-2 text-xs rounded-md w-full flex items-center justify-between hover:bg-[var(--bg-elevated)]">
          <span className="flex items-center gap-2"><Users className="w-3.5 h-3.5" /> {t("authorAliases")}</span>
          {suggestionCount > 0 && (
            <span className="text-2xs font-medium tabular-nums text-[var(--accent)]">{suggestionCount}</span>
          )}
        </button>
        <button onClick={onOpenNoise} className="min-h-7 px-2 text-xs rounded-md w-full flex items-center gap-2 hover:bg-[var(--bg-elevated)]">
          <Filter className="w-3.5 h-3.5" /> {t("noiseFilter")}
        </button>
        <button onClick={onOpenSettings} className="min-h-7 px-2 text-xs rounded-md w-full flex items-center gap-2 hover:bg-[var(--bg-elevated)]">
          <Settings className="w-3.5 h-3.5" /> {t("settings")}
        </button>
        {onOpenSupport && (
          <button
            type="button"
            onClick={onOpenSupport}
            className="min-h-7 px-2 text-xs rounded-md w-full flex items-center gap-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors"
          >
            <Star className="w-3.5 h-3.5" /> {t("supportStar")}
          </button>
        )}
      </div>
    </aside>
  );
});

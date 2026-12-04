import { useState } from "react";
import {
  FolderOpen,
  FolderPlus,
  Globe,
  RefreshCw,
  Trash2,
  Users,
  Filter,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  XCircle,
  Layers,
} from "lucide-react";
import { api } from "../../api/client";
import { useAppStore } from "../../store/useAppStore";
import { formatRelativeSync } from "../../utils/format";
import { RepoOwnerIcon } from "../common/AuthorAvatar";

interface SidebarProps {
  onOpenAddRemote: () => void;
  onOpenAliases: () => void;
  onOpenNoise: () => void;
  onOpenSettings: () => void;
}

export function Sidebar({ onOpenAddRemote, onOpenAliases, onOpenNoise, onOpenSettings }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [wsName, setWsName] = useState("");
  const [editingTokenRepoId, setEditingTokenRepoId] = useState<number | null>(null);
  const [tokenDraft, setTokenDraft] = useState("");
  const [savingToken, setSavingToken] = useState(false);
  const {
    repos,
    selectedRepoIds,
    workspaces,
    aliases,
    settings,
    syncProgress,
    toggleRepoSelection,
    selectWorkspace,
    refreshRepos,
    refreshDashboard,
    setToast,
  } = useAppStore();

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

  if (collapsed) {
    return (
      <aside className="w-12 border-r border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col items-center py-3 gap-3 shrink-0">
        <button onClick={() => setCollapsed(false)} title="Expand sidebar" className="p-2 rounded hover:bg-[var(--bg-elevated)]">
          <PanelLeftOpen className="w-4 h-4" />
        </button>
        <button onClick={handleAddLocal} title="Add local repo" className="p-2 rounded hover:bg-[var(--bg-elevated)]">
          <FolderPlus className="w-4 h-4" />
        </button>
        <button onClick={onOpenAddRemote} title="Add remote URL" className="p-2 rounded hover:bg-[var(--bg-elevated)]">
          <Globe className="w-4 h-4" />
        </button>
      </aside>
    );
  }

  const suggestionCount = aliases?.suggestions?.length ?? 0;

  return (
    <aside className="w-64 border-r border-[var(--border-default)] bg-[var(--bg-surface)] flex flex-col shrink-0">
      <div className="px-3 py-3 border-b border-[var(--border-default)] flex items-center justify-between">
        <span className="font-semibold text-sm tracking-tight">GitCheckCommits</span>
        <button onClick={() => setCollapsed(true)} className="p-1 rounded text-[var(--text-muted)] hover:bg-[var(--bg-elevated)]">
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3 flex gap-2 border-b border-[var(--border-default)]">
        <button
          onClick={handleAddLocal}
          className="flex-1 flex items-center justify-center gap-1.5 text-xs font-medium py-1.5 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-elevated)] hover:border-[#8b949e]"
        >
          <FolderPlus className="w-3.5 h-3.5" /> Local
        </button>
        <button
          onClick={onOpenAddRemote}
          className="flex-1 flex items-center justify-center gap-1.5 text-xs font-medium py-1.5 px-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-elevated)] hover:border-[#8b949e]"
        >
          <Globe className="w-3.5 h-3.5" /> Remote
        </button>
      </div>

      {workspaces.length > 0 && (
        <div className="px-3 py-2 border-b border-[var(--border-default)]">
          <div className="text-[11px] uppercase tracking-wider text-[var(--text-muted)] mb-1.5 flex items-center gap-1">
            <Layers className="w-3 h-3" /> Workspaces
          </div>
          <div className="flex flex-wrap gap-1">
            {workspaces.map((ws) => (
              <span
                key={ws.id}
                className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border border-[var(--border-default)] hover:border-[#58a6ff]"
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
                  title="Delete workspace"
                  className="text-[var(--text-muted)] hover:text-[#f85149]"
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1">
        <div className="px-1 text-[11px] uppercase tracking-wider text-[var(--text-muted)] flex items-center justify-between">
          <span>Repositories ({repos.length})</span>
          {selectedRepoIds.length > 0 && (
            <button
              onClick={() => void api.syncRepos(selectedRepoIds).catch((err) => setToast(String(err)))}
              className="text-[11px] text-[#58a6ff] hover:underline flex items-center gap-1"
            >
              <RefreshCw className="w-3 h-3" /> Sync
            </button>
          )}
        </div>

        {repos.map((r) => {
          const checked = selectedRepoIds.includes(r.id);
          const prog = syncProgress[r.id];
          const busy = prog && ["cloning", "fetching", "indexing"].includes(prog.stage);
          return (
            <div
              key={r.id}
              className={`group rounded-md px-2 py-1.5 border ${
                checked ? "border-[#1f6feb]/70 bg-[#1f6feb]/10" : "border-transparent hover:bg-[var(--bg-elevated)]/60"
              }`}
            >
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleRepoSelection(r.id)}
                  className="accent-[#1f6feb] rounded"
                />
                <RepoOwnerIcon
                  ownerName={r.ownerName}
                  ownerAvatarUrl={r.ownerAvatarUrl}
                  onlineEnabled={settings.avatarsOnlineEnabled}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium truncate" title={r.ownerName ? `${r.ownerName}/${r.name}` : r.name}>
                    {r.name}
                  </div>
                  <div className="text-[10px] text-[var(--text-muted)] truncate">
                    {r.ownerName ? `${r.ownerName} • ` : ""}
                    {r.sourceType === "remote" ? (r.cloneMode === "commits_only" ? "Remote (commits)" : "Remote") : "Local"} •{" "}
                    {formatRelativeSync(r.lastSyncedAt)}
                  </div>
                </div>
                <div className={`flex items-center gap-1 ${busy ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"}`}>
                  <button
                    onClick={() => void handleRevealRepo(r.id)}
                    title={r.sourceType === "remote" ? `Show cache on disk (${r.cachePath})` : `Show folder (${r.cachePath})`}
                    className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                  </button>
                  {busy ? (
                    <button
                      onClick={() => void api.cancelSync(r.id).catch((err) => setToast(String(err)))}
                      title="Cancel sync"
                      className="text-[#f85149]"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                    </button>
                  ) : (
                    <button
                      onClick={() => void api.syncRepo(r.id).catch((err) => setToast(String(err)))}
                      title="Sync"
                      className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => void handleRemoveRepo(r.id)}
                    title={r.sourceType === "remote" ? "Remove repository & delete local cache" : "Remove repository from list"}
                    className="text-[var(--text-muted)] hover:text-[#f85149]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {busy && (
                <div className="mt-1 text-[10px] text-[#58a6ff] truncate">{prog.message}</div>
              )}
              {r.lastError && !busy && (
                <div className="mt-1 space-y-1">
                  <div className="flex items-center justify-between gap-1 text-[10px] text-[#f85149]">
                    <span className="truncate" title={r.lastError}>{r.lastError}</span>
                    {r.sourceType === "remote" && editingTokenRepoId !== r.id && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTokenRepoId(r.id);
                          setTokenDraft("");
                        }}
                        className="shrink-0 underline text-[#58a6ff]"
                      >
                        Token
                      </button>
                    )}
                  </div>
                  {r.sourceType === "remote" && editingTokenRepoId === r.id && (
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
                        placeholder="PAT (blank to clear)"
                        aria-label={`Personal Access Token for ${r.name}`}
                        autoFocus
                        className="min-w-0 flex-1 text-[10px] px-1.5 py-0.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)] text-[var(--text-primary)]"
                      />
                      <button
                        type="submit"
                        disabled={savingToken}
                        className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-[#238636] text-white disabled:opacity-50"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingTokenRepoId(null);
                          setTokenDraft("");
                        }}
                        className="shrink-0 text-[10px] px-1.5 py-0.5 rounded border border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        Cancel
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {selectedRepoIds.length > 1 && (
          <div className="pt-2 px-1 flex gap-1">
            <input
              value={wsName}
              onChange={(e) => setWsName(e.target.value)}
              placeholder="Save group as..."
              className="flex-1 text-xs px-2 py-1 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)]"
            />
            <button onClick={handleSaveWorkspace} className="text-xs px-2 py-1 rounded bg-[#238636] text-white">
              Save
            </button>
          </div>
        )}
      </div>

      <div className="p-2 border-t border-[var(--border-default)] space-y-1 text-xs">
        <button onClick={onOpenAliases} className="w-full flex items-center justify-between px-2 py-1.5 rounded hover:bg-[var(--bg-elevated)]">
          <span className="flex items-center gap-2"><Users className="w-3.5 h-3.5" /> Author Aliases</span>
          {suggestionCount > 0 && (
            <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-[#1f6feb] text-white">{suggestionCount}</span>
          )}
        </button>
        <button onClick={onOpenNoise} className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-[var(--bg-elevated)]">
          <Filter className="w-3.5 h-3.5" /> Noise Filter
        </button>
        <button onClick={onOpenSettings} className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-[var(--bg-elevated)]">
          <Settings className="w-3.5 h-3.5" /> Settings
        </button>
      </div>
    </aside>
  );
}

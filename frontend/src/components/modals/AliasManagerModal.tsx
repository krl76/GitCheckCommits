import { useEffect, useState } from "react";
import { X, Trash2, GitMerge, Pencil, Check } from "lucide-react";
import { api } from "../../api/client";
import type { AliasGroup, AliasState } from "../../api/types";
import { useAppStore } from "../../store/useAppStore";
import { useEscapeKey } from "./useEscapeKey";

export function AliasManagerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [state, setState] = useState<AliasState | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [canonicalName, setCanonicalName] = useState("");
  const [editingGroupId, setEditingGroupId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState("");
  const { selectedRepoIds, refreshRepos, refreshDashboard, setToast } = useAppStore();

  useEscapeKey(open, onClose);

  const reload = async () => {
    const s = await api.listAliases();
    setState(s);
    await refreshRepos();
    await refreshDashboard();
  };

  useEffect(() => {
    if (!open) {
      setSelected([]);
      setCanonicalName("");
      setEditingGroupId(null);
      setEditingName("");
      return;
    }
    let cancelled = false;
    api
      .listAliases()
      .then((s) => {
        if (!cancelled) setState(s);
      })
      .catch((err) => {
        if (!cancelled) setToast(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [open, setToast]);

  if (!open) return null;

  const pickBestName = (emails: string[]): string => {
    if (!state) return emails[0] ?? "";
    const matched = state.ungrouped
      .filter((u) => emails.includes(u.emailNorm))
      .sort((a, b) => b.commitCount - a.commitCount);
    const named = matched.find((u) => u.latestName.trim() !== "" && !u.latestName.includes("@"));
    return named?.latestName.trim() || matched[0]?.latestName.trim() || emails[0] || "";
  };

  const pickBestEmail = (emails: string[]): string => {
    if (!state) return emails[0] ?? "";
    const matched = state.ungrouped
      .filter((u) => emails.includes(u.emailNorm))
      .sort((a, b) => b.commitCount - a.commitCount);
    return matched[0]?.emailNorm || emails[0] || "";
  };

  const mergeEmails = async (name: string, emails: string[]) => {
    if (emails.length < 2) return;
    const resolvedName = name.trim() || pickBestName(emails);
    const resolvedEmail = pickBestEmail(emails);
    try {
      await api.saveAliasGroup({
        id: 0,
        canonicalName: resolvedName,
        canonicalEmail: resolvedEmail,
        avatarColor: "",
        memberEmails: emails,
      });
      setSelected([]);
      setCanonicalName("");
      await reload();
    } catch (err) {
      setToast(String(err));
    }
  };

  const handleRenameGroup = async (group: AliasGroup) => {
    const trimmed = editingName.trim();
    if (!trimmed) return;
    try {
      await api.saveAliasGroup({
        ...group,
        canonicalName: trimmed,
      });
      setEditingGroupId(null);
      setEditingName("");
      await reload();
    } catch (err) {
      setToast(String(err));
    }
  };

  const handleImportMailmap = async () => {
    if (selectedRepoIds.length === 0) return;
    try {
      const count = await api.importMailmap(selectedRepoIds[0]);
      setToast(count > 0 ? `Imported ${count} .mailmap groups` : "No .mailmap file found in selected repository");
      await reload();
    } catch (err) {
      setToast(String(err));
    }
  };

  const handleDeleteGroup = async (id: number) => {
    try {
      await api.deleteAliasGroup(id);
      await reload();
    } catch (err) {
      setToast(String(err));
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[85vh] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-default)] flex flex-col"
      >
        <div className="p-4 border-b border-[var(--border-default)] flex items-center justify-between">
          <h2 className="text-sm font-semibold">Author Aliases & .mailmap</h2>
          <div className="flex items-center gap-2">
            {selectedRepoIds.length > 0 && (
              <button onClick={() => void handleImportMailmap()} className="text-xs px-2.5 py-1 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)]">
                Import .mailmap
              </button>
            )}
            <button onClick={onClose} aria-label="Close" className="p-1 rounded hover:bg-[var(--bg-elevated)]">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-4 overflow-y-auto space-y-5 text-xs">
          {state && state.suggestions.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-semibold text-[#58a6ff]">Suggested Duplicates</h3>
              {state.suggestions.map((sug, i) => (
                <div key={i} className="p-2.5 rounded border border-[#1f6feb]/40 bg-[#1f6feb]/10 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">{sug.suggestedName} <span className="text-[var(--text-muted)]">({sug.reason})</span></div>
                    <div className="font-mono text-[11px] text-[var(--text-muted)]">{sug.emails.join(" + ")}</div>
                  </div>
                  <button
                    onClick={() => void mergeEmails(sug.suggestedName, sug.emails)}
                    className="px-2.5 py-1 rounded bg-[#1f6feb] text-white flex items-center gap-1 shrink-0"
                  >
                    <GitMerge className="w-3 h-3" /> Merge
                  </button>
                </div>
              ))}
            </div>
          )}

          {state && state.groups.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-semibold">Merged Groups ({state.groups.length})</h3>
              {state.groups.map((g) => {
                const isEditing = editingGroupId === g.id;
                return (
                  <div key={g.id} className="p-2.5 rounded border border-[var(--border-default)] flex items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleRenameGroup(g);
                          }}
                          className="flex items-center gap-1.5 mb-1"
                        >
                          <input
                            autoFocus
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            placeholder="Display name"
                            className="flex-1 px-2 py-1 text-xs rounded bg-[var(--bg-canvas)] border border-[#1f6feb]"
                          />
                          <button
                            type="submit"
                            title="Save name"
                            className="p-1 rounded bg-[#238636] text-white"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingGroupId(null);
                              setEditingName("");
                            }}
                            title="Cancel rename"
                            className="p-1 rounded border border-[var(--border-default)] hover:bg-[var(--bg-elevated)]"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <div className="font-medium truncate">{g.canonicalName}</div>
                      )}
                      <div className="font-mono text-[11px] text-[var(--text-muted)] break-all">{g.memberEmails.join(", ")}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {!isEditing && (
                        <button
                          onClick={() => {
                            setEditingGroupId(g.id);
                            setEditingName(g.canonicalName);
                          }}
                          className="p-1.5 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                          title="Rename group"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => void handleDeleteGroup(g.id)}
                        className="p-1.5 rounded text-[#f85149] hover:bg-[var(--bg-elevated)]"
                        title="Unmerge group"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {state && (
            <div className="space-y-2">
              <h3 className="font-semibold">Ungrouped Authors (select 2+ to merge)</h3>
              {selected.length >= 2 && (
                <div className="flex gap-2">
                  <input
                    value={canonicalName}
                    onChange={(e) => setCanonicalName(e.target.value)}
                    placeholder={`Canonical display name (default: ${pickBestName(selected)})`}
                    className="flex-1 px-2.5 py-1.5 rounded bg-[var(--bg-canvas)] border border-[var(--border-default)]"
                  />
                  <button
                    onClick={() => void mergeEmails(canonicalName, selected)}
                    className="px-3 py-1.5 rounded bg-[#238636] text-white font-medium"
                  >
                    Merge {selected.length}
                  </button>
                </div>
              )}
              <div className="max-h-56 overflow-y-auto divide-y divide-[var(--border-default)] border border-[var(--border-default)] rounded">
                {state.ungrouped.map((u) => {
                  const checked = selected.includes(u.emailNorm);
                  return (
                    <label key={u.emailNorm} className="flex items-center justify-between px-2.5 py-1.5 cursor-pointer hover:bg-[var(--bg-elevated)]/50">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelected((prev) =>
                              prev.includes(u.emailNorm) ? prev.filter((x) => x !== u.emailNorm) : [...prev, u.emailNorm]
                            )
                          }
                          className="accent-[#1f6feb]"
                        />
                        <span className="font-medium">{u.latestName}</span>
                        <span className="font-mono text-[var(--text-muted)]">&lt;{u.emailNorm}&gt;</span>
                      </span>
                      <span className="text-[var(--text-muted)]">{u.commitCount} commits</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import * as AppBindings from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";
import type {
  AliasGroup,
  AliasState,
  AnalyticsQuery,
  AppSettings,
  CloneMode,
  ContributorDetailResponse,
  DashboardResponse,
  GitStatus,
  NoiseRule,
  RemoteRepoPreview,
  Repository,
  SyncProgress,
  Workspace,
} from "./types";

// Runtime bridge safely delegates to Wails generated bindings.
const b = AppBindings as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;

export const api = {
  checkGitAvailable: () => b.CheckGitAvailable() as Promise<GitStatus>,
  pickLocalDirectory: () => b.PickLocalDirectory() as Promise<string>,
  addLocalRepo: (path: string, name: string) => b.AddLocalRepo(path, name) as Promise<Repository>,
  probeRemoteRepo: (url: string, token: string) =>
    b.ProbeRemoteRepo({ url, token }) as Promise<RemoteRepoPreview>,
  addRemoteRepo: (url: string, name: string, token: string, cloneMode: CloneMode = "full") =>
    b.AddRemoteRepo({ url, name, token, cloneMode }) as Promise<Repository>,
  openRepoLocation: (repoId: number) => b.OpenRepoLocation(repoId) as Promise<string>,
  updateRemoteToken: (repoId: number, token: string) => b.UpdateRemoteToken(repoId, token) as Promise<void>,
  removeRepo: (repoId: number) => b.RemoveRepo(repoId) as Promise<void>,
  listRepos: () => b.ListRepos() as Promise<Repository[]>,
  syncRepo: (repoId: number) => b.SyncRepo(repoId) as Promise<void>,
  syncRepos: (repoIds: number[]) => b.SyncRepos(repoIds) as Promise<void>,
  cancelSync: (repoId: number) => b.CancelSync(repoId) as Promise<void>,
  listBranches: (repoIds: number[]) => b.ListBranches(repoIds) as Promise<string[]>,
  listWorkspaces: () => b.ListWorkspaces() as Promise<Workspace[]>,
  saveWorkspace: (ws: Omit<Workspace, "createdAt">) => b.SaveWorkspace(ws) as Promise<Workspace>,
  deleteWorkspace: (id: number) => b.DeleteWorkspace(id) as Promise<void>,
  getDashboard: (q: AnalyticsQuery) => b.GetDashboard(q) as Promise<DashboardResponse>,
  getContributorDetail: (q: AnalyticsQuery & { authorKey: string; searchText: string }) =>
    b.GetContributorDetail(q) as Promise<ContributorDetailResponse>,
  listAliases: () => b.ListAliases() as Promise<AliasState>,
  saveAliasGroup: (g: AliasGroup) => b.SaveAliasGroup(g) as Promise<AliasGroup>,
  deleteAliasGroup: (id: number) => b.DeleteAliasGroup(id) as Promise<void>,
  importMailmap: (repoId: number) => b.ImportMailmap(repoId) as Promise<number>,
  listNoiseRules: () => b.ListNoiseRules() as Promise<NoiseRule[]>,
  saveNoiseRules: (rules: NoiseRule[]) => b.SaveNoiseRules(rules) as Promise<void>,
  resetNoiseRulesToDefault: () => b.ResetNoiseRulesToDefault() as Promise<NoiseRule[]>,
  getSettings: () => b.GetSettings() as Promise<AppSettings>,
  saveSettings: (s: AppSettings) => b.SaveSettings(s) as Promise<void>,
  exportCSV: (q: AnalyticsQuery, mode: "summary" | "commits") => b.ExportCSV(q, mode) as Promise<string>,
  exportJSON: (q: AnalyticsQuery) => b.ExportJSON(q) as Promise<string>,
  savePNGFile: (defaultName: string, dataURL: string) => b.SavePNGFile(defaultName, dataURL) as Promise<string>,
  onSyncProgress: (cb: (p: SyncProgress) => void) => {
    try {
      return EventsOn("sync:progress", cb);
    } catch {
      return () => {};
    }
  },
};

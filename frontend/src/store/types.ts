import type { StateCreator } from "zustand";
import type {
  AliasState,
  AnalyticsQuery,
  AppSettings,
  BranchMode,
  DashboardResponse,
  DeviceCodeResponse,
  GitHubProfile,
  GitHubProfileDetail,
  GitStatus,
  MetricType,
  NoiseRule,
  PeriodPreset,
  RepoGroup,
  Repository,
  SyncProgress,
  UnifiedProfile,
  UpdateInfo,
  UpdateProgress,
  ViewMode,
  Workspace,
} from "../api/types";
import type { TranslationKey } from "../i18n";

export const STALE_SYNC_SECONDS = 30 * 60;

export function isStaleSync(
  lastSyncedAt: number | null | undefined,
  nowSec = Math.floor(Date.now() / 1000),
  thresholdSec = STALE_SYNC_SECONDS,
): boolean {
  return !lastSyncedAt || lastSyncedAt <= 0 || nowSec - lastSyncedAt >= thresholdSec;
}

export interface ReposSlice {
  repos: Repository[];
  repoGroups: RepoGroup[];
  selectedRepoIds: number[];
  workspaces: Workspace[];
  branches: string[];
  syncProgress: Record<number, SyncProgress>;

  refreshRepos: () => Promise<void>;
  toggleRepoSelection: (repoId: number) => void;
  toggleGroupSelection: (groupId: number) => void;
  selectOnlyRepo: (repoId: number) => void;
  selectWorkspace: (ws: Workspace) => void;
  createRepoGroup: (name: string, color?: string, memberRepoIds?: number[]) => Promise<RepoGroup | null>;
  updateRepoGroup: (id: number, patch: { name?: string; color?: string; collapsed?: boolean }) => Promise<void>;
  deleteRepoGroup: (id: number) => Promise<void>;
  reorderRepoGroups: (groupIds: number[]) => Promise<void>;
  moveRepos: (groupId: number | null, orderedRepoIds: number[]) => Promise<void>;
  autoGroupReposByOwner: () => Promise<void>;
  handleSyncProgress: (p: SyncProgress) => void;
}

export interface ProfilesSlice {
  profiles: GitHubProfile[];
  selectedProfileIds: number[];
  unifiedProfiles: UnifiedProfile[];
  activeUnifiedProfileId: number | null;
  profileDetails: Record<number, GitHubProfileDetail>;
  syncingProfileIds: Record<number, boolean>;
  deviceFlow: DeviceCodeResponse | null;
  deviceFlowBusy: boolean;
  deviceFlowError: string | null;

  addGitHubProfile: (loginOrUrl: string, token: string, isSelf: boolean) => Promise<GitHubProfile | null>;
  addGitLabProfile: (usernameOrUrl: string, token: string, isSelf: boolean) => Promise<GitHubProfile | null>;
  syncGitHubProfile: (id: number, silent?: boolean) => Promise<void>;
  updateGitHubProfileToken: (profileId: number, token: string) => Promise<void>;
  removeGitHubProfile: (id: number) => Promise<void>;
  setSelfGitHubProfile: (id: number) => Promise<void>;
  startGitHubDeviceFlow: () => Promise<void>;
  startGitLabDeviceFlow: () => Promise<void>;
  cancelGitHubDeviceFlow: () => void;
  selectOnlyProfile: (id: number) => void;
  toggleProfileSelection: (id: number) => void;
  createUnifiedProfile: (displayName: string, memberIds: number[]) => Promise<UnifiedProfile | null>;
  deleteUnifiedProfile: (id: number) => Promise<void>;
  selectUnifiedProfile: (id: number) => void;
}

export interface DashboardSlice {
  branchMode: BranchMode;
  branchName: string;
  periodPreset: PeriodPreset;
  fromUnix: number | null;
  toUnix: number | null;
  metric: MetricType;
  granularity: "auto" | "day" | "week" | "month";
  excludeMerges: boolean;
  firstParent: boolean;
  noiseFilterEnabled: boolean;
  hideNoiseOnlyCommits: boolean;
  searchAuthor: string;
  dashboard: DashboardResponse | null;
  loadingDashboard: boolean;

  buildQuery: () => AnalyticsQuery;
  refreshDashboard: () => Promise<void>;
  setBranchFilter: (mode: BranchMode, name?: string) => void;
  setPeriodPreset: (preset: PeriodPreset) => void;
  setBrushRange: (fromUnix: number | null, toUnix: number | null) => void;
  setMetric: (metric: MetricType) => void;
  setExcludeMerges: (v: boolean) => void;
  setFirstParent: (v: boolean) => void;
  setNoiseFilterEnabled: (v: boolean) => void;
  setHideNoiseOnlyCommits: (v: boolean) => void;
  setSearchAuthor: (s: string) => void;
}

export interface UpdatesSlice {
  appVersion: string;
  updateInfo: UpdateInfo | null;
  updateProgress: UpdateProgress | null;
  checkingUpdate: boolean;
  installingUpdate: boolean;
  updateDismissed: boolean;

  handleUpdateProgress: (p: UpdateProgress) => void;
  checkForUpdate: (silent?: boolean) => Promise<void>;
  installUpdate: () => Promise<void>;
  dismissUpdate: () => void;
}

export interface SettingsSlice {
  gitStatus: GitStatus | null;
  settings: AppSettings;
  viewMode: ViewMode;
  aliases: AliasState | null;
  noiseRules: NoiseRule[];
  toast: string | null;
  activeAuthorKey: string | null;

  setViewMode: (mode: ViewMode) => void;
  setActiveAuthorKey: (key: string | null) => void;
  setToast: (msg: string | null) => void;
  applyTheme: (theme: string, customTheme?: string) => void;
}

export interface AppStoreState extends ReposSlice, ProfilesSlice, DashboardSlice, UpdatesSlice, SettingsSlice {
  loadInitial: () => Promise<void>;
  refreshStaleData: (forceCheck?: boolean) => Promise<void>;
}

export type AppSliceCreator<T> = StateCreator<AppStoreState, [], [], T>;

export type Translator = (key: TranslationKey, vars?: Record<string, string | number>) => string;

export function isCommitsOnlySelection(repos: Repository[], selectedRepoIds: number[]): boolean {
  if (selectedRepoIds.length === 0) return false;
  const selected = repos.filter((r) => selectedRepoIds.includes(r.id));
  return selected.length > 0 && selected.every((r) => r.cloneMode === "commits_only");
}

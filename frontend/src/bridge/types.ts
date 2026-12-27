export type GameFamily = 'Endfield' | 'Arknights';

export interface GameChannelDto {
  iconName: string;
  storeName: string;
  labelZh: string;
  labelEn: string;
  family: string;
  gameId: string;
  channel: string;
  channelLabel: string;
  compatibilityGroup: string;
  iconUrl: string;
  fallbackCoverUrl: string;
  roundIconCorners: boolean;
  supportsGameManagement: boolean;
  supportsAccountSwitch: boolean;
  supportsPayloadUpdate: boolean;
  isConfigured: boolean;
  isAvailable: boolean;
}

export interface ToolLinkDto {
  id: string;
  name: string;
  url: string;
  iconUrl: string;
  builtIn: boolean;
  isEnabled?: boolean;
}

export interface ToolCatalogStateDto {
  iconName: string;
  activeTools: ToolLinkDto[];
  builtInTools: ToolLinkDto[];
  customTools: ToolLinkDto[];
}

export interface ToolMutationResultDto {
  state: ToolCatalogStateDto;
  games: GameItemDto[];
}

export interface WebsiteIconProbeDto {
  normalizedUrl: string;
  suggestedName: string;
  iconUrl: string;
  iconPath: string;
  source: 'html-link' | 'root-favicon' | 'local' | 'none';
}

export interface ImportedToolIconDto {
  iconPath: string;
  iconUrl: string;
}

export interface GameItemDto {
  iconName: string;
  displayName: string;
  labelZh: string;
  labelEn: string;
  family: string;
  gameId: string;
  channel: string;
  channelLabel: string;
  rootPath: string;
  localVersion: string;
  accountSwitchEnabled: boolean;
  customLaunchArgsEnabled: boolean;
  customLaunchArgs: string;
  independentChannelClient: boolean;
  linkedClientGroupId: string;
  supportsGameManagement: boolean;
  supportsAccountSwitch: boolean;
  supportsPayloadUpdate: boolean;
  iconUrl: string;
  fallbackCoverUrl: string;
  roundIconCorners: boolean;
  playtimeText: string;
  tools: ToolLinkDto[];
}

export type GameStateKind =
  | 'ready'
  | 'notInstalled'
  | 'hasUpdate'
  | 'downloading'
  | 'pausing'
  | 'paused'
  | 'repairing'
  | 'running'
  | 'conflict'
  | 'unknown';

export interface GameStatusDto {
  iconName: string;
  state: GameStateKind;
  isInstalled: boolean;
  hasUpdate: boolean;
  hasPreload: boolean;
  preloadCompleted: boolean;
  isRunning: boolean;
  canStop: boolean;
  canPause: boolean;
  localVersion: string;
  remoteVersion: string;
  preloadVersion: string;
  installPath: string;
  sharedRootMode: string;
  detectedBaseChannel: string;
  isSharedRoot: boolean;
  sharedChannels: string[];
  playtimeText: string;
  progressPercent: number;
  downloadedBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  operationStage: string;
  errorMessage: string;
}

export interface OperationProgressEvent {
  iconName: string;
  kind: string;
  stage: string;
  message: string;
  downloadedBytes: number;
  totalBytes: number;
  progressPercent: number;
  speedBytesPerSec: number;
  canPause: boolean;
  done: boolean;
  failed: boolean;
  canceled: boolean;
}

export interface NoticeBannerDto {
  imageUrl: string;
  jumpUrl: string;
}

export interface NoticeItemDto {
  category: string;
  title: string;
  date: string;
  jumpUrl: string;
}

export interface GameMediaDto {
  iconName: string;
  coverUrl: string;
  customVideoUrl: string;
  isVideoEnabled: boolean;
  banners: NoticeBannerDto[];
  notices: NoticeItemDto[];
}

export interface AccountInfoDto {
  id: string;
  remark: string;
  isDefault: boolean;
  isEnabled: boolean;
  hasSnapshot: boolean;
}

export interface AccountStateDto {
  iconName: string;
  supported: boolean;
  enabled: boolean;
  sdkIdentified: boolean;
  defaultAccountId: string;
  accounts: AccountInfoDto[];
}

export interface ServerPayloadInfoDto {
  iconName: string;
  payloadDirectoryName: string;
  displayNameZh: string;
  displayNameEn: string;
  family: string;
  version: string;
  fileCount: number;
  totalBytes: number;
  updatedAtUtc: string;
  directoryExists: boolean;
  autoUpdateEnabled: boolean;
  supportsOnlineUpdate: boolean;
  isCurrentVersion: boolean;
}

export interface PayloadIntegrityDto {
  iconName: string;
  status: 'verified' | 'partial' | 'missing' | 'corrupt' | 'warning';
  message: string;
  version: string;
  checkedFiles: number;
}

export interface PayloadUpdateBatchDto {
  profiles: ServerPayloadInfoDto[];
  results: PayloadProgressEvent[];
}

export interface PayloadProgressEvent {
  iconName: string;
  automatic?: boolean;
  stage: string;
  version: string;
  currentFile: string;
  fileIndex: number;
  fileCount: number;
  downloadedBytes: number;
  totalBytes: number;
  done: boolean;
  failed: boolean;
  errorMessage: string;
}

export interface LegacyDetectionDto {
  configExists: boolean;
  configPath: string;
  configuredGamesCount: number;
  configuredInstalledGamesCount: number;
  accountBackupCount: number;
  hasPlaytime: boolean;
  hasCovers: boolean;
  detectedLoadPath: string;
  detectedLoadChannels: string[];
  hasEndSteam: boolean;
  alreadyImportedAtUtc: string;
  shouldPromptImport: boolean;
}

export interface ImportLegacyOptions {
  importConfig: boolean;
  importAccounts: boolean;
  importPlaytime: boolean;
  importCovers: boolean;
  importPayloads: boolean;
  customLoadPath: string;
}

export interface ImportLegacyResultDto {
  importedGames: number;
  importedAccounts: number;
  importedPayloadChannels: number;
  importedPlaytime: boolean;
  importedCovers: boolean;
  warnings: string[];
}

export interface UpdateMirrorOptionDto {
  id: string;
  name: string;
  description: string;
}

export interface AppSettingsDto {
  language: string;
  closeAfterLaunch: boolean;
  hideToTrayOnLaunch: boolean;
  lowResourceMode: boolean;
  showTrayIcon: boolean;
  minimizeToTray: boolean;
  checkGameUpdates: boolean;
  archiveLauncherImages: boolean;
  protectBiliAccountCache: boolean;
  hideToolSidebar: boolean;
  showGameData: boolean;
  gameDataExpanded: boolean;
  useHardLink: boolean;
  accentMode: 'game' | 'endfield' | 'arknights';
  updateMirror: string;
  updateMirrors: UpdateMirrorOptionDto[];
  enableVideoBackground: boolean;
  requireAdminOnStartup: boolean;
  payloadOnboardingDismissed: boolean;
  customVideoBgPaths: Record<string, string>;
  selectedIconName: string;
  isElevated: boolean;
  appVersion: string;
  configDir: string;
  payloadDir: string;
  logsDir: string;
}

export interface AppUpdateInfo {
  currentVersion: string;
  latestVersion: string | null;
  available: boolean;
  releaseUrl: string | null;
  downloadBytes: number;
  sourceName?: string | null;
}

export type SignProvider = 'skyland' | 'skport';

export interface SignProviderStateDto {
  provider: SignProvider;
  tokenCount: number;
  maskedTokens: string[];
  signEnabled: boolean;
  startupSignEnabled: boolean;
  lastAutoSignDate: string;
  logs: string[];
}

export interface SkylandQrLoginDto {
  scanId: string;
  scanUrl: string;
}

export interface SkylandQrPollDto {
  status: number;
  message: string;
  completed: boolean;
  expired: boolean;
  state: SignProviderStateDto;
}

export interface SignRunResultDto {
  success: boolean;
  succeeded: number;
  failed: number;
  messages: string[];
  state: SignProviderStateDto;
}

export interface SignProgressEvent {
  provider: SignProvider;
  message: string;
  done: boolean;
  success: boolean;
}

export interface DashboardRoleSummaryDto {
  uid: string;
  nickname: string;
}

export interface DashboardMetricDto {
  iconName: string;
  iconUrl: string;
  label: string;
  current: string;
  total: string;
  ratioPercent: number | null;
  rawText: string;
}

export interface GameDashboardDto {
  iconName: string;
  supportsGameData: boolean;
  visible: boolean;
  expanded: boolean;
  weeklyPlaytime: string;
  totalPlaytime: string;
  playtimeSummary: string;
  hasData: boolean;
  loading: boolean;
  playerName: string;
  playerLevel: string;
  selectedUid: string;
  selectedIndex: number;
  roleCount: number;
  roles: DashboardRoleSummaryDto[];
  metrics: DashboardMetricDto[];
  statusMessage: string;
  emptyMessage: string;
  disclaimer: string;
  needsSkylandLogin: boolean;
}

export interface WindowStateDto {
  isMaximized: boolean;
  isElevated: boolean;
}

export interface SelectedGameData {
  status?: GameStatusDto | null;
  media?: GameMediaDto | null;
  dashboard?: GameDashboardDto | null;
  accounts?: AccountStateDto | null;
}

export interface BootStateDto {
  selectedGameData?: SelectedGameData | null;
  settings: AppSettingsDto;
  games: GameItemDto[];
  channels: GameChannelDto[];
  migration: LegacyDetectionDto;
  payloads?: ServerPayloadInfoDto[];
  shouldPromptPayloadOnboarding?: boolean;
  selectedIconName: string;
  windowState: WindowStateDto;
}

export interface MissingServerPayloadErrorData {
  iconName: string;
  targetLabel: string;
  baseChannelLabel: string;
  payloadDirectoryName: string;
  supportsOnlineUpdate: boolean;
}

export interface ToastMessage {
  id: string;
  kind: 'info' | 'success' | 'warn' | 'error';
  message: string;
}

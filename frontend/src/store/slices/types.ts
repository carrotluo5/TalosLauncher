import type { StoreApi } from 'zustand';
import type { AppUpdateSummary } from '@launcher-kit/ui';
import type {
  AccountStateDto,
  AppSettingsDto,
  BootStateDto,
  GameChannelDto,
  GameDashboardDto,
  GameItemDto,
  GameMediaDto,
  GameStatusDto,
  ImportedToolIconDto,
  ImportLegacyOptions,
  ImportLegacyResultDto,
  LegacyDetectionDto,
  MissingServerPayloadErrorData,
  PayloadProgressEvent,
  PayloadUpdateBatchDto,
  SelectedGameData,
  ServerPayloadInfoDto,
  SignProvider,
  SignProviderStateDto,
  SignRunResultDto,
  SkylandQrLoginDto,
  SkylandQrPollDto,
  ToastMessage,
  ToolCatalogStateDto,
  WebsiteIconProbeDto,
  WindowStateDto,
} from '../../bridge/types';

export type ModalKind =
  | null
  | 'addGame'
  | 'manageTools'
  | 'accounts'
  | 'playtime'
  | 'downloads'
  | 'gameSettings'
  | 'globalSettings'
  | 'migrationPrompt'
  | 'payloadOnboarding'
  | 'missingPayload'
  | 'signHub';

export type GlobalSettingsTab =
  | 'general'
  | 'migration'
  | 'payloads'
  | 'appearance'
  | 'logs'
  | 'about';

export interface LauncherState {
  booted: boolean;
  bootError: string;
  settings: AppSettingsDto | null;
  games: GameItemDto[];
  channels: GameChannelDto[];
  migration: LegacyDetectionDto | null;
  selectedIconName: string;
  selectedAccountIds: Record<string, string>;
  statuses: Record<string, GameStatusDto>;
  media: Record<string, GameMediaDto>;
  accounts: Record<string, AccountStateDto>;
  dashboards: Record<string, GameDashboardDto>;
  toolStates: Record<string, ToolCatalogStateDto>;
  skylandState: SignProviderStateDto | null;
  skportState: SignProviderStateDto | null;
  signBusy: Record<SignProvider, boolean>;
  payloads: ServerPayloadInfoDto[];
  payloadProgress: Record<string, PayloadProgressEvent>;
  payloadUpdating: boolean;
  speedHistory: Record<string, number[]>;
  launchBusy: Record<string, boolean>;
  stopBusy: Record<string, boolean>;
  windowState: WindowStateDto;
  modal: ModalKind;
  missingPayloadPrompt: (MissingServerPayloadErrorData & { message: string }) | null;
  signTab: SignProvider;
  globalSettingsTab: GlobalSettingsTab;
  availableUpdate: AppUpdateSummary | null;
  toasts: ToastMessage[];

  bootstrap: () => Promise<void>;
  selectGame: (iconName: string) => Promise<void>;
  refreshStatus: (iconName: string) => Promise<boolean>;
  refreshMedia: (iconName: string, force?: boolean) => Promise<boolean>;
  setCustomVideo: (iconName: string, filePath: string) => Promise<void>;
  loadAccounts: (iconName: string) => Promise<void>;
  setSelectedAccountId: (iconName: string, accountId: string) => void;
  setDefaultAccount: (iconName: string, accountId: string, apply: boolean) => Promise<void>;
  launchGame: (iconName: string) => Promise<void>;
  stopGame: (iconName: string) => Promise<void>;
  startUpdate: (iconName: string) => Promise<void>;
  pauseUpdate: (iconName: string) => Promise<void>;
  startPreload: (iconName: string) => Promise<void>;
  startRepair: (iconName: string) => Promise<void>;
  clearCache: (iconName: string) => Promise<void>;
  addGame: (iconName: string) => Promise<void>;
  removeGame: (iconName: string) => Promise<void>;
  reorderGames: (iconNames: string[]) => Promise<void>;
  loadToolState: (iconName: string) => Promise<ToolCatalogStateDto | null>;
  probeToolWebsite: (url: string) => Promise<WebsiteIconProbeDto>;
  importToolIcon: (filePath: string) => Promise<ImportedToolIconDto>;
  addBuiltInTool: (iconName: string, toolId: string, insertIndex?: number) => Promise<void>;
  addCustomTool: (
    iconName: string,
    payload: {
      name: string;
      url: string;
      localIconPath?: string;
      preFetchedIconPath?: string;
      insertIndex?: number;
    },
  ) => Promise<void>;
  removeTool: (iconName: string, toolId: string) => Promise<void>;
  reorderTools: (iconName: string, toolIds: string[]) => Promise<void>;
  refreshCustomToolIcon: (iconName: string, toolId: string) => Promise<void>;
  resetTools: (iconName: string) => Promise<void>;
  updateGameSettings: (
    iconName: string,
    patch: {
      rootPath?: string;
      accountSwitchEnabled?: boolean;
      customLaunchArgsEnabled?: boolean;
      customLaunchArgs?: string;
      independentChannelClient?: boolean;
    },
  ) => Promise<void>;
  updateSettings: (patch: Partial<AppSettingsDto>) => Promise<void>;
  loadPayloads: (invalidatedIcon?: string) => Promise<void>;
  setPayloadAutoUpdate: (iconName: string, enabled: boolean) => Promise<void>;
  updatePayloads: (iconNames: string[], force?: boolean) => Promise<PayloadUpdateBatchDto>;
  cancelPayloads: () => Promise<void>;
  importPayloadsFromDir: (sourceDir: string) => Promise<number>;
  dismissMigration: () => Promise<void>;
  dismissPayloadOnboarding: () => Promise<void>;
  clearMissingPayloadPrompt: () => void;
  importMigration: (options: ImportLegacyOptions) => Promise<ImportLegacyResultDto>;

  // Game data dashboard
  loadDashboard: (iconName: string) => Promise<void>;
  refreshDashboard: (iconName: string, force?: boolean) => Promise<boolean>;
  switchDashboardRole: (iconName: string, direction: number) => Promise<void>;
  setDashboardExpanded: (iconName: string, expanded: boolean) => Promise<void>;

  // Skyland & SKPORT sign center
  loadSignStates: () => Promise<void>;
  openSignHub: (tab?: SignProvider) => void;
  setSignTab: (tab: SignProvider) => void;
  signNow: (provider: SignProvider) => Promise<SignRunResultDto | null>;
  updateSignSettings: (
    provider: SignProvider,
    patch: { signEnabled?: boolean; startupSignEnabled?: boolean },
  ) => Promise<void>;
  addSignTokens: (provider: SignProvider, tokens: string) => Promise<void>;
  removeSignToken: (provider: SignProvider, index: number) => Promise<void>;
  clearSignTokens: (provider: SignProvider) => Promise<void>;
  clearSignLogs: (provider: SignProvider) => Promise<void>;
  createSkylandQr: () => Promise<SkylandQrLoginDto>;
  pollSkylandQr: (scanId: string) => Promise<SkylandQrPollDto>;
  sendSkylandCode: (phone: string) => Promise<void>;
  loginSkylandCode: (phone: string, code: string) => Promise<void>;
  loginSkylandPassword: (phone: string, password: string) => Promise<void>;
  loginSkportPassword: (account: string, password: string) => Promise<void>;

  openModal: (modal: ModalKind, tab?: GlobalSettingsTab) => void;
  closeModal: () => void;
  setAvailableUpdate: (info: AppUpdateSummary | null) => void;
  pushToast: (kind: ToastMessage['kind'], message: string) => void;
  dismissToast: (id: string) => void;
}

export type LauncherSet = StoreApi<LauncherState>['setState'];
export type LauncherGet = StoreApi<LauncherState>['getState'];

export interface PayloadReadState {
  previous: ServerPayloadInfoDto[];
  invalidated: Set<string>;
  request: Promise<void>;
}

export interface LauncherRuntime {
  accountReads: Map<string, Promise<void>>;
  accountDefaultChanges: Map<string, Promise<void>>;
  pendingPauses: Set<string>;
  deferredPayloadRefresh: boolean;
  payloadRead: PayloadReadState | undefined;
  expansionRequest: number;
  bootRequest: Promise<void> | undefined;
  signStateRequest: Promise<void> | undefined;
  selections: Map<string, Promise<void>>;
  refreshes: Map<string, Promise<void>>;
  refreshedAt: Map<string, number>;
  syncTheme: () => void;
  refreshCachedStatus: (iconName: string) => Promise<void>;
  refreshIfDue: (key: string, ttl: number, refresh: () => Promise<boolean>) => void;
  loadSelection: (iconName: string, initial?: SelectedGameData | null) => Promise<void>;
  applyBoot: (boot: BootStateDto, importing?: boolean) => void;
  saveAccountState: (iconName: string, accountState: AccountStateDto, useDefault?: boolean) => void;
  installation: (iconName: string) => string;
}

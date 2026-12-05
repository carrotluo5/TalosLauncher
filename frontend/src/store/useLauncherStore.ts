import { create } from 'zustand';
import { onBridgeEvent, rpc, RpcError } from '../bridge/client';
import type {
  AccountInfoDto,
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
  OperationProgressEvent,
  PayloadProgressEvent,
  ServerPayloadInfoDto,
  SignProgressEvent,
  SignProvider,
  SignProviderStateDto,
  SignRunResultDto,
  SkylandQrLoginDto,
  SkylandQrPollDto,
  ToastMessage,
  ToolCatalogStateDto,
  ToolMutationResultDto,
  WebsiteIconProbeDto,
  WindowStateDto,
} from '../bridge/types';
import { applyThemeCssVars, resolveThemeTokens } from '../theme/gameThemes';

export type ModalKind =
  | null
  | 'addGame'
  | 'manageTools'
  | 'accounts'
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

export function canLaunchWithAccount(account: AccountInfoDto): boolean {
  return account.isEnabled && account.hasSnapshot;
}

export function resolveEffectiveAccountId(
  accState: AccountStateDto | undefined,
  preferredId: string | undefined,
): string {
  if (!accState) return '';
  const launchAccounts = accState.accounts.filter(canLaunchWithAccount);
  if (preferredId && launchAccounts.some((a) => a.id === preferredId)) {
    return preferredId;
  }
  const defaultAccount = launchAccounts.find((a) => a.id === accState.defaultAccountId);
  return defaultAccount?.id ?? launchAccounts[0]?.id ?? '';
}

interface LauncherState {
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
  speedHistory: Record<string, number[]>;
  launchBusy: Record<string, boolean>;
  stopBusy: Record<string, boolean>;
  windowState: WindowStateDto;
  modal: ModalKind;
  missingPayloadPrompt: (MissingServerPayloadErrorData & { message: string }) | null;
  overlayActive: boolean;
  signTab: SignProvider;
  globalSettingsTab: GlobalSettingsTab;
  toasts: ToastMessage[];

  bootstrap: () => Promise<void>;
  selectGame: (iconName: string) => Promise<void>;
  refreshStatus: (iconName: string) => Promise<void>;
  refreshMedia: (iconName: string, force?: boolean) => Promise<void>;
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
  loadPayloads: () => Promise<void>;
  setPayloadAutoUpdate: (iconName: string, enabled: boolean) => Promise<void>;
  updatePayloads: (iconNames: string[], force?: boolean) => Promise<ServerPayloadInfoDto[]>;
  cancelPayloads: () => Promise<void>;
  importPayloadsFromDir: (sourceDir: string) => Promise<number>;
  dismissMigration: () => Promise<void>;
  dismissPayloadOnboarding: () => Promise<void>;
  clearMissingPayloadPrompt: () => void;
  importMigration: (options: ImportLegacyOptions) => Promise<ImportLegacyResultDto>;

  // Game data dashboard
  loadDashboard: (iconName: string) => Promise<void>;
  refreshDashboard: (iconName: string, force?: boolean) => Promise<void>;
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
  setOverlayActive: (active: boolean) => void;
  pushToast: (kind: ToastMessage['kind'], message: string) => void;
  dismissToast: (id: string) => void;
}

let eventsWired = false;

export const useLauncherStore = create<LauncherState>((set, get) => {
  const accountReads = new Map<string, Promise<void>>();
  const accountDefaultChanges = new Map<string, Promise<void>>();
  const pendingPauses = new Set<string>();

  async function refreshCachedStatus(iconName: string) {
    try {
      const status = await rpc<GameStatusDto>('games.getStatus', { iconName });
      set((s) => ({ statuses: { ...s.statuses, [iconName]: status } }));
    } catch {
      // The host will publish the next available status update.
    }
  }

  function saveAccountState(iconName: string, accountState: AccountStateDto, useDefault = false) {
    set((s) => {
      let selectedAccountIds = s.selectedAccountIds;
      const preferredId = selectedAccountIds[iconName];
      const keepPreference = !useDefault && accountState.accounts.some(
        (account) => account.id === preferredId && canLaunchWithAccount(account),
      );
      if (preferredId && !keepPreference) {
        selectedAccountIds = { ...selectedAccountIds };
        delete selectedAccountIds[iconName];
      }
      return { accounts: { ...s.accounts, [iconName]: accountState }, selectedAccountIds };
    });
  }

  function syncTheme() {
    const { settings, games, selectedIconName } = get();
    const active = games.find((g) => g.iconName === selectedIconName);
    const tokens = resolveThemeTokens(settings?.accentMode, active?.family);
    applyThemeCssVars(tokens);
  }

  function wireEvents() {
    if (eventsWired) return;
    eventsWired = true;

    onBridgeEvent<GameStatusDto>('game:statusChanged', (status) => {
      set((s) => {
        const nextHistory = { ...s.speedHistory };
        if (status.state === 'downloading' && status.speedBytesPerSec >= 0) {
          const prev = nextHistory[status.iconName] ?? [];
          nextHistory[status.iconName] = [...prev.slice(-23), status.speedBytesPerSec];
        } else if (status.state !== 'downloading') {
          nextHistory[status.iconName] = [];
        }
        return {
          statuses: { ...s.statuses, [status.iconName]: status },
          speedHistory: nextHistory,
        };
      });
    });

    onBridgeEvent<GameMediaDto>('game:mediaUpdated', (mediaDto) => {
      set((s) => ({
        media: { ...s.media, [mediaDto.iconName]: mediaDto },
      }));
    });

    onBridgeEvent<GameDashboardDto>('dashboard:updated', (dash) => {
      set((s) => ({
        dashboards: { ...s.dashboards, [dash.iconName]: dash },
      }));
    });

    onBridgeEvent<SignProgressEvent>('sign:progress', (ev) => {
      const appendStateLog = (prev: SignProviderStateDto | null): SignProviderStateDto | null => {
        if (!prev) return prev;
        const msg = (ev.message ?? '').trim();
        if (!msg) return prev;
        const nextLogs = [...prev.logs, msg].slice(-200);
        return { ...prev, logs: nextLogs };
      };

      set((s) => ({
        skylandState: ev.provider === 'skyland' ? appendStateLog(s.skylandState) : s.skylandState,
        skportState: ev.provider === 'skport' ? appendStateLog(s.skportState) : s.skportState,
      }));
    });

    onBridgeEvent<OperationProgressEvent>('game:operationProgress', (ev) => {
      if (ev.kind === 'launch') {
        set((s) => ({
          launchBusy: { ...s.launchBusy, [ev.iconName]: !ev.done },
        }));
      }
      if (ev.done && ev.failed && ev.message) {
        get().pushToast('error', ev.message);
      }
    });

    onBridgeEvent<PayloadProgressEvent>('payload:progress', (ev) => {
      set((s) => ({
        payloadProgress: { ...s.payloadProgress, [ev.iconName]: ev },
      }));
      if (ev.done) {
        void get().loadPayloads();
      }
    });

    onBridgeEvent<WindowStateDto>('window:stateChanged', (windowState) => {
      set({ windowState });
    });

    onBridgeEvent<{ kind: ToastMessage['kind']; message: string }>('app:toast', (t) => {
      get().pushToast(t.kind || 'info', t.message);
    });

    onBridgeEvent<{ modal?: ModalKind; tab?: GlobalSettingsTab }>('app:openModal', (ev) => {
      if (ev?.modal) {
        get().openModal(ev.modal, ev.tab);
      }
    });
  }

  async function applyToolMutation(
    iconName: string,
    method: string,
    params: Record<string, unknown>,
    options?: {
      successMessage?: string;
      throwOnError?: boolean;
      errorToastKind?: 'error' | 'warn';
    },
  ) {
    try {
      const res = await rpc<ToolMutationResultDto>(method, { iconName, ...params });
      set((s) => ({
        toolStates: { ...s.toolStates, [iconName]: res.state },
        games: res.games,
      }));
      if (options?.successMessage) {
        get().pushToast('success', options.successMessage);
      }
    } catch (err) {
      if (options?.throwOnError) throw err;
      get().pushToast(
        options?.errorToastKind ?? 'error',
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  return {
    booted: false,
    bootError: '',
    settings: null,
    games: [],
    channels: [],
    migration: null,
    selectedIconName: '',
    selectedAccountIds: {},
    statuses: {},
    media: {},
    accounts: {},
    dashboards: {},
    toolStates: {},
    skylandState: null,
    skportState: null,
    signBusy: { skyland: false, skport: false },
    payloads: [],
    payloadProgress: {},
    speedHistory: {},
    launchBusy: {},
    stopBusy: {},
    windowState: { isMaximized: false, isElevated: false },
    modal: null,
    missingPayloadPrompt: null,
    overlayActive: false,
    signTab: 'skyland',
    globalSettingsTab: 'general',
    toasts: [],

    bootstrap: async () => {
      wireEvents();
      try {
        const boot = await rpc<BootStateDto>('app.getBootState');
        const selected = boot.selectedIconName || boot.games[0]?.iconName || '';
        const bootPayloads = boot.payloads ?? [];
        set({
          booted: true,
          bootError: '',
          settings: boot.settings,
          games: boot.games,
          channels: boot.channels,
          migration: boot.migration,
          payloads: bootPayloads,
          selectedIconName: selected,
          windowState: boot.windowState,
          modal: boot.migration?.shouldPromptImport
            ? 'migrationPrompt'
            : boot.shouldPromptPayloadOnboarding
              ? 'payloadOnboarding'
              : null,
        });
        syncTheme();

        if (selected) {
          await get().selectGame(selected);
        }
        if (boot.payloads === undefined) {
          void get().loadPayloads();
        }
        void get().loadSignStates();
      } catch (err) {
        set({
          booted: true,
          bootError: err instanceof Error ? err.message : String(err),
        });
      }
    },

    selectGame: async (iconName) => {
      set({ selectedIconName: iconName });
      syncTheme();
      void rpc('games.select', { iconName }).catch(() => {});

      const [cachedStatus, cachedMedia, cachedDash] = await Promise.all([
        rpc<GameStatusDto>('games.getStatus', { iconName }),
        rpc<GameMediaDto>('media.getCached', { iconName }),
        rpc<GameDashboardDto>('dashboard.get', { iconName }),
        get().loadAccounts(iconName),
      ]);

      set((s) => ({
        statuses: { ...s.statuses, [iconName]: cachedStatus },
        media: { ...s.media, [iconName]: cachedMedia },
        dashboards: { ...s.dashboards, [iconName]: cachedDash },
      }));

      void get().refreshStatus(iconName);
      void get().refreshMedia(iconName, false);
      if (cachedDash.visible && cachedDash.expanded && cachedDash.supportsGameData) {
        void get().refreshDashboard(iconName, false);
      }
    },

    refreshStatus: async (iconName) => {
      try {
        const st = await rpc<GameStatusDto>('games.refreshStatus', { iconName });
        set((s) => ({ statuses: { ...s.statuses, [iconName]: st } }));
      } catch {
        // Ignore transient status refresh errors.
      }
    },

    refreshMedia: async (iconName, force = false) => {
      try {
        const m = await rpc<GameMediaDto>('media.refresh', { iconName, force });
        set((s) => ({ media: { ...s.media, [iconName]: m } }));
      } catch {
        // Ignore transient media refresh errors.
      }
    },

    loadAccounts: (iconName) => {
      const request: Promise<void> = rpc<AccountStateDto>('accounts.getState', { iconName })
        .then(
          (accountState) => {
            const latest = accountReads.get(iconName);
            if (latest !== request) return latest;
            saveAccountState(iconName, accountState);
          },
          (error) => {
            const latest = accountReads.get(iconName);
            if (latest !== request) return latest;
            throw error;
          },
        )
        .finally(() => {
          if (accountReads.get(iconName) === request) accountReads.delete(iconName);
        });
      accountReads.set(iconName, request);
      return request;
    },

    setSelectedAccountId: (iconName, accountId) =>
      set((s) => ({
        selectedAccountIds: {
          ...s.selectedAccountIds,
          [iconName]: accountId,
        },
      })),

    setDefaultAccount: async (iconName, accountId, apply) => {
      const previous = accountDefaultChanges.get(iconName);
      const request = (async () => {
        await previous?.catch(() => {});
        const method = apply ? 'accounts.switch' : 'accounts.setDefault';
        const accountState = await rpc<AccountStateDto>(method, { iconName, accountId });
        accountReads.delete(iconName);
        saveAccountState(iconName, accountState, true);
      })();
      accountDefaultChanges.set(iconName, request);
      try {
        await request;
      } finally {
        if (accountDefaultChanges.get(iconName) === request) accountDefaultChanges.delete(iconName);
      }
    },

    launchGame: async (iconName) => {
      const { games, launchBusy, stopBusy } = get();
      if (launchBusy[iconName] || stopBusy[iconName]) return;
      set((s) => ({ launchBusy: { ...s.launchBusy, [iconName]: true } }));
      try {
        const game = games.find((g) => g.iconName === iconName);
        let accountId = '';
        if (game?.supportsAccountSwitch && game.accountSwitchEnabled) {
          await accountDefaultChanges.get(iconName);
          const accountRead = accountReads.get(iconName);
          if (accountRead || !get().accounts[iconName]) {
            await (accountRead ?? get().loadAccounts(iconName));
          }
          const { accounts, selectedAccountIds } = get();
          accountId = resolveEffectiveAccountId(accounts[iconName], selectedAccountIds[iconName]);
        }
        await rpc('games.launch', { iconName, accountId });
        const [nextGames] = await Promise.all([
          rpc<GameItemDto[]>('games.list'),
          refreshCachedStatus(iconName),
        ]);
        set({ games: nextGames });
        void get().refreshStatus(iconName);
        void get().loadDashboard(iconName);
      } catch (err) {
        if (
          err instanceof RpcError &&
          err.code === 'MISSING_SERVER_PAYLOAD' &&
          err.data &&
          typeof err.data === 'object'
        ) {
          const data = err.data as MissingServerPayloadErrorData;
          set({
            missingPayloadPrompt: {
              ...data,
              message: err.message,
            },
            modal: 'missingPayload',
          });
          return;
        }
        get().pushToast('error', err instanceof Error ? err.message : String(err));
      } finally {
        set((s) => ({ launchBusy: { ...s.launchBusy, [iconName]: false } }));
      }
    },

    stopGame: async (iconName) => {
      const { launchBusy, stopBusy, statuses } = get();
      if (launchBusy[iconName] || stopBusy[iconName] || !statuses[iconName]?.canStop) return;
      set((s) => ({ stopBusy: { ...s.stopBusy, [iconName]: true } }));
      try {
        if (!(await rpc<boolean>('games.stop', { iconName }))) {
          get().pushToast('info', '游戏进程已退出。');
        }
      } catch (err) {
        get().pushToast('error', err instanceof Error ? err.message : String(err));
      } finally {
        await refreshCachedStatus(iconName);
        set((s) => ({ stopBusy: { ...s.stopBusy, [iconName]: false } }));
      }
    },

    startUpdate: async (iconName) => {
      try {
        await rpc('games.startUpdate', { iconName });
        const games = await rpc<GameItemDto[]>('games.list');
        set({ games });
      } catch (err) {
        get().pushToast('error', err instanceof Error ? err.message : String(err));
      }
    },

    pauseUpdate: async (iconName) => {
      if (pendingPauses.has(iconName)) return;
      pendingPauses.add(iconName);
      try {
        if (await rpc<boolean>('games.pauseUpdate', { iconName })) return;
        void get().refreshStatus(iconName);
        get().pushToast('info', '当前下载已结束或暂时无法暂停。');
      } catch (err) {
        get().pushToast('error', err instanceof Error ? err.message : String(err));
        void get().refreshStatus(iconName);
      } finally {
        pendingPauses.delete(iconName);
      }
    },

    startPreload: async (iconName) => {
      try {
        await rpc('games.startPreload', { iconName });
      } catch (err) {
        get().pushToast('error', err instanceof Error ? err.message : String(err));
      }
    },

    startRepair: async (iconName) => {
      try {
        await rpc('games.startRepair', { iconName });
      } catch (err) {
        get().pushToast('error', err instanceof Error ? err.message : String(err));
      }
    },

    clearCache: async (iconName) => {
      try {
        const deleted = await rpc<boolean>('games.clearCache', { iconName });
        get().pushToast(
          deleted ? 'success' : 'info',
          deleted ? '下载缓存已清理。' : '当前目录无下载缓存，已重置下载状态。',
        );
      } catch (err) {
        get().pushToast('error', err instanceof Error ? err.message : String(err));
      }
    },

    addGame: async (iconName) => {
      try {
        const added = await rpc<GameItemDto>('games.add', { iconName });
        const [games, channels] = await Promise.all([
          rpc<GameItemDto[]>('games.list'),
          rpc<GameChannelDto[]>('games.listChannels'),
        ]);
        set({ games, channels });
        await get().selectGame(added.iconName);
        get().pushToast('success', `已添加 ${added.displayName}`);
      } catch (err) {
        get().pushToast('warn', err instanceof Error ? err.message : String(err));
      }
    },

    removeGame: async (iconName) => {
      const games = await rpc<GameItemDto[]>('games.remove', { iconName });
      const channels = await rpc<GameChannelDto[]>('games.listChannels');
      const currentSelected = get().selectedIconName;
      const nextSelected =
        currentSelected === iconName ? games[0]?.iconName ?? '' : currentSelected;
      set({ games, channels });
      if (nextSelected && nextSelected !== currentSelected) {
        await get().selectGame(nextSelected);
      } else if (!nextSelected) {
        set({ selectedIconName: '' });
      }
    },

    reorderGames: async (iconNames) => {
      const games = await rpc<GameItemDto[]>('games.reorder', { iconNames });
      set({ games });
    },

    loadToolState: async (iconName) => {
      if (!iconName) return null;
      try {
        const state = await rpc<ToolCatalogStateDto>('tools.getState', { iconName });
        set((s) => ({
          toolStates: { ...s.toolStates, [iconName]: state },
        }));
        return state;
      } catch (err) {
        get().pushToast('error', err instanceof Error ? err.message : String(err));
        return null;
      }
    },

    probeToolWebsite: async (url) => rpc<WebsiteIconProbeDto>('tools.probeWebsite', { url }),

    importToolIcon: async (filePath) => rpc<ImportedToolIconDto>('tools.importIcon', { filePath }),

    addBuiltInTool: async (iconName, toolId, insertIndex) =>
      applyToolMutation(
        iconName,
        'tools.addBuiltIn',
        { toolId, ...(insertIndex !== undefined ? { insertIndex } : {}) },
        { successMessage: '已添加工具至右侧栏' },
      ),

    addCustomTool: async (iconName, payload) =>
      applyToolMutation(iconName, 'tools.addCustom', payload, {
        successMessage: `已添加「${payload.name}」`,
        throwOnError: true,
      }),

    removeTool: async (iconName, toolId) =>
      applyToolMutation(iconName, 'tools.remove', { toolId }),

    reorderTools: async (iconName, toolIds) =>
      applyToolMutation(iconName, 'tools.reorder', { toolIds }),

    refreshCustomToolIcon: async (iconName, toolId) =>
      applyToolMutation(
        iconName,
        'tools.refreshCustomIcon',
        { toolId },
        { successMessage: '已重新识别网站图标', errorToastKind: 'warn' },
      ),

    resetTools: async (iconName) =>
      applyToolMutation(iconName, 'tools.reset', {}, { successMessage: '已恢复默认工具与顺位' }),

    updateGameSettings: async (iconName, patch) => {
      await rpc('games.updateSettings', { iconName, ...patch });
      const games = await rpc<GameItemDto[]>('games.list');
      set({ games });
      await get().refreshStatus(iconName);
      await get().loadAccounts(iconName);
    },

    updateSettings: async (patch) => {
      const updated = await rpc<AppSettingsDto>('settings.update', patch);
      set({ settings: updated });
      syncTheme();
      if (typeof patch.showGameData === 'boolean') {
        const current = get().selectedIconName;
        if (current) {
          void get().loadDashboard(current);
        }
      }
    },

    loadPayloads: async () => {
      try {
        const payloads = await rpc<ServerPayloadInfoDto[]>('payloads.list');
        set({ payloads });
      } catch {
        // Ignore.
      }
    },

    setPayloadAutoUpdate: async (iconName, enabled) => {
      const payloads = await rpc<ServerPayloadInfoDto[]>('payloads.setAutoUpdate', {
        iconName,
        enabled,
      });
      set({ payloads });
    },

    updatePayloads: async (iconNames, force = false) => {
      const payloads = await rpc<ServerPayloadInfoDto[]>('payloads.update', {
        iconNames,
        force,
      });
      set({ payloads });
      return payloads;
    },

    cancelPayloads: async () => {
      await rpc('payloads.cancel');
    },

    importPayloadsFromDir: async (sourceDir) => {
      const res = await rpc<{ importedCount: number; profiles: ServerPayloadInfoDto[] }>(
        'payloads.importFromDir',
        { sourceDir },
      );
      set({ payloads: res.profiles });
      get().pushToast('success', `已导入 ${res.importedCount} 个渠道切服资源。`);
      return res.importedCount;
    },

    dismissMigration: async () => {
      await rpc('migration.dismiss');
      set((s) => {
        const shouldOpenPayloadOnboarding =
          s.modal === 'migrationPrompt' &&
          !s.settings?.payloadOnboardingDismissed &&
          s.payloads.some((p) => p.supportsOnlineUpdate) &&
          s.payloads.every((p) => !p.directoryExists);
        return {
          modal:
            s.modal === 'migrationPrompt'
              ? shouldOpenPayloadOnboarding
                ? 'payloadOnboarding'
                : null
              : s.modal,
          migration: s.migration ? { ...s.migration, shouldPromptImport: false } : null,
        };
      });
    },

    dismissPayloadOnboarding: async () => {
      await get().updateSettings({ payloadOnboardingDismissed: true });
      set((s) => ({
        modal: s.modal === 'payloadOnboarding' ? null : s.modal,
      }));
    },

    clearMissingPayloadPrompt: () =>
      set((s) => ({
        missingPayloadPrompt: null,
        modal: s.modal === 'missingPayload' ? null : s.modal,
      })),

    importMigration: async (options) => {
      const res = await rpc<ImportLegacyResultDto>('migration.import', { ...options });
      const boot = await rpc<BootStateDto>('app.getBootState');
      const selected = boot.selectedIconName || boot.games[0]?.iconName || '';
      set({
        settings: boot.settings,
        games: boot.games,
        channels: boot.channels,
        migration: boot.migration,
        selectedIconName: selected,
      });
      syncTheme();
      if (selected) {
        await get().selectGame(selected);
      }
      await get().loadPayloads();
      await get().loadSignStates();
      return res;
    },

    loadDashboard: async (iconName) => {
      try {
        const dash = await rpc<GameDashboardDto>('dashboard.get', { iconName });
        set((s) => ({
          dashboards: { ...s.dashboards, [iconName]: dash },
        }));
      } catch {
        // Ignore.
      }
    },

    refreshDashboard: async (iconName, force = false) => {
      try {
        set((s) => {
          const cur = s.dashboards[iconName];
          if (!cur) return s;
          return {
            dashboards: {
              ...s.dashboards,
              [iconName]: { ...cur, loading: true },
            },
          };
        });
        const dash = await rpc<GameDashboardDto>('dashboard.refresh', { iconName, force });
        set((s) => ({
          dashboards: { ...s.dashboards, [iconName]: dash },
        }));
      } catch (err) {
        set((s) => {
          const cur = s.dashboards[iconName];
          if (!cur) return s;
          return {
            dashboards: {
              ...s.dashboards,
              [iconName]: { ...cur, loading: false },
            },
          };
        });
        get().pushToast('warn', err instanceof Error ? err.message : String(err));
      }
    },

    switchDashboardRole: async (iconName, direction) => {
      try {
        const dash = await rpc<GameDashboardDto>('dashboard.switchRole', { iconName, direction });
        set((s) => ({
          dashboards: { ...s.dashboards, [iconName]: dash },
        }));
      } catch (err) {
        get().pushToast('warn', err instanceof Error ? err.message : String(err));
      }
    },

    setDashboardExpanded: async (iconName, expanded) => {
      try {
        const dash = await rpc<GameDashboardDto>('dashboard.setExpanded', { iconName, expanded });
        set((s) => ({
          dashboards: { ...s.dashboards, [iconName]: dash },
          settings: s.settings ? { ...s.settings, gameDataExpanded: expanded } : s.settings,
        }));
        if (expanded && dash.supportsGameData && !dash.hasData) {
          void get().refreshDashboard(iconName, false);
        }
      } catch (err) {
        get().pushToast('warn', err instanceof Error ? err.message : String(err));
      }
    },

    loadSignStates: async () => {
      try {
        const [skylandState, skportState] = await Promise.all([
          rpc<SignProviderStateDto>('sign.getSkyland'),
          rpc<SignProviderStateDto>('sign.getSkport'),
        ]);
        set({ skylandState, skportState });
      } catch {
        // Ignore.
      }
    },

    openSignHub: (tab) =>
      set((s) => ({
        modal: 'signHub',
        signTab: tab ?? s.signTab,
      })),

    setSignTab: (tab) => set({ signTab: tab }),

    signNow: async (provider) => {
      set((s) => ({ signBusy: { ...s.signBusy, [provider]: true } }));
      try {
        const method = provider === 'skyland' ? 'sign.skylandSignNow' : 'sign.skportSignNow';
        const res = await rpc<SignRunResultDto>(method);
        set((s) => ({
          skylandState: provider === 'skyland' ? res.state : s.skylandState,
          skportState: provider === 'skport' ? res.state : s.skportState,
        }));
        const label = provider === 'skyland' ? '森空岛' : 'SKPORT';
        get().pushToast(
          res.failed > 0 && res.succeeded === 0 ? 'warn' : 'success',
          `${label}签到完成：成功 ${res.succeeded}，失败 ${res.failed}`,
        );
        return res;
      } catch (err) {
        get().pushToast('error', err instanceof Error ? err.message : String(err));
        return null;
      } finally {
        set((s) => ({ signBusy: { ...s.signBusy, [provider]: false } }));
      }
    },

    updateSignSettings: async (provider, patch) => {
      const method =
        provider === 'skyland' ? 'sign.skylandUpdateSettings' : 'sign.skportUpdateSettings';
      const state = await rpc<SignProviderStateDto>(method, patch);
      set((s) => ({
        skylandState: provider === 'skyland' ? state : s.skylandState,
        skportState: provider === 'skport' ? state : s.skportState,
      }));
    },

    addSignTokens: async (provider, tokens) => {
      const method = provider === 'skyland' ? 'sign.skylandAddTokens' : 'sign.skportAddTokens';
      const state = await rpc<SignProviderStateDto>(method, { tokens });
      set((s) => ({
        skylandState: provider === 'skyland' ? state : s.skylandState,
        skportState: provider === 'skport' ? state : s.skportState,
      }));
      if (provider === 'skyland' && get().selectedIconName) {
        void get().refreshDashboard(get().selectedIconName, true);
      }
      get().pushToast('success', 'Token 已保存并去重。');
    },

    removeSignToken: async (provider, index) => {
      const method =
        provider === 'skyland' ? 'sign.skylandRemoveToken' : 'sign.skportRemoveToken';
      const state = await rpc<SignProviderStateDto>(method, { index });
      set((s) => ({
        skylandState: provider === 'skyland' ? state : s.skylandState,
        skportState: provider === 'skport' ? state : s.skportState,
      }));
      if (provider === 'skyland' && get().selectedIconName) {
        void get().refreshDashboard(get().selectedIconName, true);
      }
    },

    clearSignTokens: async (provider) => {
      const method =
        provider === 'skyland' ? 'sign.skylandClearTokens' : 'sign.skportClearTokens';
      const state = await rpc<SignProviderStateDto>(method);
      set((s) => ({
        skylandState: provider === 'skyland' ? state : s.skylandState,
        skportState: provider === 'skport' ? state : s.skportState,
      }));
      if (provider === 'skyland' && get().selectedIconName) {
        void get().loadDashboard(get().selectedIconName);
      }
    },

    clearSignLogs: async (provider) => {
      const method = provider === 'skyland' ? 'sign.skylandClearLogs' : 'sign.skportClearLogs';
      const state = await rpc<SignProviderStateDto>(method);
      set((s) => ({
        skylandState: provider === 'skyland' ? state : s.skylandState,
        skportState: provider === 'skport' ? state : s.skportState,
      }));
    },

    createSkylandQr: async () => rpc<SkylandQrLoginDto>('sign.skylandCreateQr'),

    pollSkylandQr: async (scanId) => {
      const res = await rpc<SkylandQrPollDto>('sign.skylandPollQr', { scanId });
      if (res.completed && res.state) {
        set({ skylandState: res.state });
        get().pushToast('success', '森空岛扫码登录成功');
        if (get().selectedIconName) {
          void get().refreshDashboard(get().selectedIconName, true);
        }
      }
      return res;
    },

    sendSkylandCode: async (phone) => {
      await rpc('sign.skylandSendCode', { phone });
      get().pushToast('success', '验证码已发送，请查收短信。');
    },

    loginSkylandCode: async (phone, code) => {
      const state = await rpc<SignProviderStateDto>('sign.skylandLoginCode', { phone, code });
      set({ skylandState: state });
      get().pushToast('success', '森空岛短信登录成功');
      if (get().selectedIconName) {
        void get().refreshDashboard(get().selectedIconName, true);
      }
    },

    loginSkylandPassword: async (phone, password) => {
      const state = await rpc<SignProviderStateDto>('sign.skylandLoginPassword', {
        phone,
        password,
      });
      set({ skylandState: state });
      get().pushToast('success', '森空岛密码登录成功');
      if (get().selectedIconName) {
        void get().refreshDashboard(get().selectedIconName, true);
      }
    },

    loginSkportPassword: async (account, password) => {
      const state = await rpc<SignProviderStateDto>('sign.skportLoginPassword', {
        account,
        password,
      });
      set({ skportState: state });
      get().pushToast('success', 'SKPORT 登录成功');
    },

    openModal: (modal, tab) =>
      set((s) => ({
        modal,
        globalSettingsTab: tab ?? s.globalSettingsTab,
      })),

    closeModal: () => set({ modal: null }),

    setOverlayActive: (active) => set({ overlayActive: active }),

    pushToast: (kind, message) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      set((s) => ({
        toasts: [...s.toasts.slice(-3), { id, kind, message }],
      }));
      setTimeout(() => {
        get().dismissToast(id);
      }, 4200);
    },

    dismissToast: (id) =>
      set((s) => ({
        toasts: s.toasts.filter((t) => t.id !== id),
      })),
  };
});

import { create } from 'zustand';
import { shallow } from 'zustand/vanilla/shallow';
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
  PayloadUpdateBatchDto,
  SelectedGameData,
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
import {
  beginGameTask, bindInstallRoot, finishPending, forgetPaused, markPausing, queuePayloads,
  receiveGameProgress, receivePayloadProgress, runningUpdateId, type GameTaskKind,
} from './downloadTasks';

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

export function hasAutomaticPayloadUpdate(state: Pick<LauncherState, 'payloadProgress'>) {
  return Object.values(state.payloadProgress).some((ev) => ev.automatic && !ev.done);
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
  payloadUpdating: boolean;
  speedHistory: Record<string, number[]>;
  launchBusy: Record<string, boolean>;
  stopBusy: Record<string, boolean>;
  windowState: WindowStateDto;
  modal: ModalKind;
  missingPayloadPrompt: (MissingServerPayloadErrorData & { message: string }) | null;
  signTab: SignProvider;
  globalSettingsTab: GlobalSettingsTab;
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
  pushToast: (kind: ToastMessage['kind'], message: string) => void;
  dismissToast: (id: string) => void;
}

let eventsWired = false;

export const useLauncherStore = create<LauncherState>((set, get) => {
  const accountReads = new Map<string, Promise<void>>();
  const accountDefaultChanges = new Map<string, Promise<void>>();
  const pendingPauses = new Set<string>();
  let deferredPayloadRefresh = false;
  let payloadRead: {
    previous: ServerPayloadInfoDto[];
    invalidated: Set<string>;
    request: Promise<void>;
  } | undefined;
  let expansionRequest = 0;
  let bootRequest: Promise<void> | undefined;
  let signStateRequest: Promise<void> | undefined;
  const selections = new Map<string, Promise<void>>();
  const refreshes = new Map<string, Promise<void>>();
  const refreshedAt = new Map<string, number>();

  // Only automatic network refreshes use this short cache. Always re-check the
  // local process and account when switching, and never delay an explicit action.
  function refreshIfDue(key: string, ttl: number, refresh: () => Promise<boolean>) {
    if (refreshes.has(key) || Date.now() - (refreshedAt.get(key) ?? -Infinity) < ttl) return;
    const request = refresh().then((ok) => {
      if (ok && refreshes.get(key) === request) refreshedAt.set(key, Date.now());
    }).finally(() => {
      if (refreshes.get(key) === request) refreshes.delete(key);
    });
    refreshes.set(key, request);
  }

  function loadSelection(iconName: string, initial?: SelectedGameData | null) {
    const pending = selections.get(iconName);
    if (pending) return pending;

    // Each module paints as soon as its local data is available. A failed
    // dashboard or a slow account lookup must not block the other modules.
    const status = initial?.status ? Promise.resolve() : refreshCachedStatus(iconName);
    const media = initial?.media || get().media[iconName] ? Promise.resolve() :
      rpc<GameMediaDto>('media.getCached', { iconName }).then((value) => {
        if (!get().media[iconName]) set((s) => ({ media: { ...s.media, [iconName]: value } }));
      }).catch(() => {});
    const dashboard = initial?.dashboard ? Promise.resolve() : get().loadDashboard(iconName);
    const accounts = initial?.accounts ? Promise.resolve() :
      accountReads.get(iconName) ?? get().loadAccounts(iconName);

    const request = Promise.allSettled([
      status.then(() => refreshIfDue('status:' + iconName, 15_000, () => get().refreshStatus(iconName))),
      media.then(() => refreshIfDue('media:' + iconName, 60_000, () => get().refreshMedia(iconName))),
      dashboard.then(() => {
        const dash = get().dashboards[iconName];
        if (dash?.visible && (get().settings?.gameDataExpanded ?? dash.expanded) && dash.supportsGameData) {
          refreshIfDue('dashboard:' + iconName, 30_000, () => get().refreshDashboard(iconName));
        }
      }),
      accounts,
    ]).then(() => {
      if (selections.get(iconName) === request) selections.delete(iconName);
    });
    selections.set(iconName, request);
    return request;
  }

  function applyBoot(boot: BootStateDto, importing = false) {
    const selected = boot.selectedIconName || boot.games[0]?.iconName || '';
    const data = boot.selectedGameData;
    const prompt = boot.migration?.shouldPromptImport
      ? 'migrationPrompt'
      : boot.shouldPromptPayloadOnboarding ? 'payloadOnboarding' : null;
    if (importing) {
      selections.clear();
      refreshes.clear();
      refreshedAt.clear();
      accountReads.clear();
      signStateRequest = undefined;
    }
    set({
      booted: true, bootError: '',
      settings: boot.settings, games: boot.games, channels: boot.channels,
      migration: boot.migration, payloads: boot.payloads ?? [],
      selectedIconName: selected, windowState: boot.windowState,
      modal: importing ? get().modal : prompt,
      statuses: data?.status ? { [selected]: data.status } : {},
      dashboards: data?.dashboard ? { [selected]: data.dashboard } : {},
      media: data?.media ? { [selected]: data.media } : {},
      accounts: data?.accounts ? { [selected]: data.accounts } : {},
      selectedAccountIds: {},
      skylandState: null, skportState: null,
    });
    syncTheme();
    if (selected) void loadSelection(selected, data);
    if (!boot.payloads) void get().loadPayloads();
    void get().loadSignStates();
  }

  async function refreshCachedStatus(iconName: string) {
    try {
      const previous = get().statuses[iconName];
      const status = await rpc<GameStatusDto>('games.getStatus', { iconName });
      if (get().statuses[iconName] === previous)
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
      if (status.state === 'downloading') bindInstallRoot(status.iconName, status.installPath);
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
      receiveGameProgress(ev);
      if (ev.kind === 'launch') {
        set((s) => ({
          launchBusy: { ...s.launchBusy, [ev.iconName]: !ev.done },
        }));
      }
    });

    onBridgeEvent<PayloadProgressEvent>('payload:progress', (ev) => {
      if (!ev.automatic && (!get().payloadUpdating || get().payloadProgress[ev.iconName]?.done)) return;
      receivePayloadProgress(ev);
      set((s) => ({
        payloadProgress: { ...s.payloadProgress, [ev.iconName]: ev },
      }));
      if (ev.automatic && ev.done) {
        if (get().payloadUpdating) deferredPayloadRefresh = true;
        else void get().loadPayloads(ev.iconName);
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

  function installation(iconName: string) {
    return get().games.find((g) => g.iconName === iconName)?.rootPath ||
      get().statuses[iconName]?.installPath || '';
  }

  async function runGameTask(iconName: string, kind: GameTaskKind) {
    const task = beginGameTask(kind, iconName, installation(iconName));
    if (!task) return;
    const methods = { update: 'games.startUpdate', preload: 'games.startPreload', repair: 'games.startRepair' };
    try {
      const started = await rpc<boolean>(methods[kind], { iconName });
      // A terminal progress event (including pause) wins over RPC completion.
      finishPending(task, started === false ? 'cancelled' : 'completed');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      finishPending(task, 'failed', message);
      get().pushToast('error', message);
    }
    if (kind === 'update') {
      // The folder picker can bind a new path before a transfer fails.
      try {
        const games = await rpc<GameItemDto[]>('games.list');
        set({ games });
      } catch (err) {
        get().pushToast('warn', err instanceof Error ? err.message : String(err));
      }
    }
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
    payloadUpdating: false,
    speedHistory: {},
    launchBusy: {},
    stopBusy: {},
    windowState: { isMaximized: false, isElevated: false },
    modal: null,
    missingPayloadPrompt: null,
    signTab: 'skyland',
    globalSettingsTab: 'general',
    toasts: [],

    bootstrap: () => {
      if (bootRequest) return bootRequest;
      if (get().booted && !get().bootError) return Promise.resolve();
      wireEvents();
      set({ booted: false, bootError: '' });
      bootRequest = rpc<BootStateDto>('app.getBootState')
        .then((boot) => applyBoot(boot))
        .catch((err) => set({
          booted: true,
          bootError: err instanceof Error ? err.message : String(err),
        }))
        .finally(() => { bootRequest = undefined; });
      return bootRequest;
    },

    selectGame: async (iconName) => {
      if (get().selectedIconName !== iconName) {
        set({ selectedIconName: iconName });
        syncTheme();
        void rpc('games.select', { iconName }).catch((err) => {
          get().pushToast('warn', err instanceof Error ? err.message : String(err));
        });
      } else if (get().statuses[iconName] && get().media[iconName] &&
                 get().accounts[iconName] && get().dashboards[iconName] &&
                 Date.now() - (refreshedAt.get('status:' + iconName) ?? -Infinity) < 15_000) {
        return;
      }
      await loadSelection(iconName);
    },

    refreshStatus: async (iconName) => {
      try {
        const previous = get().statuses[iconName];
        const st = await rpc<GameStatusDto>('games.refreshStatus', { iconName });
        if (get().statuses[iconName] === previous)
          set((s) => ({ statuses: { ...s.statuses, [iconName]: st } }));
        return true;
      } catch {
        return false;
      }
    },

    refreshMedia: async (iconName, force = false) => {
      try {
        const previous = get().media[iconName];
        const m = await rpc<GameMediaDto>('media.refresh', { iconName, force });
        if (get().media[iconName] === previous)
          set((s) => ({ media: { ...s.media, [iconName]: m } }));
        return true;
      } catch {
        return false;
      }
    },

    setCustomVideo: async (iconName, filePath) => {
      const media = await rpc<GameMediaDto>('media.setCustomVideo', { iconName, filePath });
      set((s) => ({ media: { ...s.media, [iconName]: media } }));
      const settings = await rpc<AppSettingsDto>('settings.get');
      set({ settings });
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
            // A launch with account switching must retry rather than use a stale snapshot.
            const accounts = { ...get().accounts };
            delete accounts[iconName];
            set({ accounts });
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

    startUpdate: (iconName) => runGameTask(iconName, 'update'),

    pauseUpdate: async (iconName) => {
      if (pendingPauses.has(iconName)) return;
      pendingPauses.add(iconName);
      const id = runningUpdateId(iconName, installation(iconName));
      try {
        if (await rpc<boolean>('games.pauseUpdate', { iconName })) {
          markPausing(id);
          return;
        }
        void get().refreshStatus(iconName);
        get().pushToast('info', '当前下载已结束或暂时无法暂停。');
      } catch (err) {
        get().pushToast('error', err instanceof Error ? err.message : String(err));
        void get().refreshStatus(iconName);
      } finally {
        pendingPauses.delete(iconName);
      }
    },

    startPreload: (iconName) => runGameTask(iconName, 'preload'),

    startRepair: (iconName) => runGameTask(iconName, 'repair'),

    clearCache: async (iconName) => {
      try {
        const deleted = await rpc<boolean>('games.clearCache', { iconName });
        forgetPaused(iconName, installation(iconName));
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
      for (const kind of ['status', 'media', 'dashboard']) {
        refreshedAt.delete(kind + ':' + iconName);
        refreshes.delete(kind + ':' + iconName);
      }
      selections.delete(iconName);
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
      void get().refreshStatus(iconName);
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

    loadPayloads: (invalidatedIcon) => {
      const previous = get().payloads;
      const pending = payloadRead?.previous === previous ? payloadRead : undefined;
      if (pending && !invalidatedIcon) return pending.request;
      // A completed automatic update needs a newer read than one already in flight.
      const invalidated = pending?.invalidated ?? new Set<string>();
      if (invalidatedIcon) invalidated.add(invalidatedIcon);
      const request = rpc<ServerPayloadInfoDto[]>('payloads.list').then((payloads) => {
        if (payloadRead?.request !== request || previous !== get().payloads || get().payloadUpdating) return;
        // Opening the tab refreshes the list. Keep an in-flight integrity check
        // tied to its unchanged profile, but invalidate it after an actual update.
        set({ payloads: payloads.map((p) => {
          const old = previous.find((entry) => entry.iconName === p.iconName);
          return old && !invalidated.has(p.iconName) && shallow(old, p) ? old : p;
        }) });
      }).catch((error) => {
        if (payloadRead?.request !== request || previous !== get().payloads) return;
        get().pushToast('warn', error instanceof Error ? error.message : String(error));
      }).finally(() => {
        if (payloadRead?.request === request) payloadRead = undefined;
      });
      payloadRead = { previous, invalidated, request };
      return request;
    },

    setPayloadAutoUpdate: async (iconName, enabled) => {
      const payloads = await rpc<ServerPayloadInfoDto[]>('payloads.setAutoUpdate', {
        iconName,
        enabled,
      });
      set({ payloads });
    },

    updatePayloads: async (iconNames, force = false) => {
      if (get().payloadUpdating || hasAutomaticPayloadUpdate(get())) throw new Error('切服资源正在更新中。');
      const targets = iconNames.length ? iconNames :
        get().payloads.filter((p) => p.supportsOnlineUpdate).map((p) => p.iconName);
      const previous = get().payloadProgress;
      const progress = { ...previous };
      for (const icon of targets) delete progress[icon];
      const queued = queuePayloads(targets);
      set({ payloadUpdating: true, payloadProgress: progress });
      try {
        const batch = await rpc<PayloadUpdateBatchDto>('payloads.update', { iconNames, force });
        // The host can already be starting its next automatic check before the reply arrives.
        const final = { ...get().payloadProgress };
        for (const result of batch.results) {
          receivePayloadProgress(result);
          if (!final[result.iconName]?.automatic) final[result.iconName] = result;
        }
        for (const task of queued) finishPending(task, 'cancelled', '未执行此渠道');
        set({ payloads: batch.profiles, payloadProgress: final });
        return batch;
      } catch (error) {
        // Keep confirmed outcomes, including failures the user can retry.
        for (const task of queued) finishPending(task, 'failed', error instanceof Error ? error.message : String(error));
        const confirmed = { ...previous };
        for (const event of Object.values(get().payloadProgress)) {
          if (event.done || event.automatic) confirmed[event.iconName] = event;
        }
        set({ payloadProgress: confirmed });
        throw error;
      } finally {
        set({ payloadUpdating: false });
        if (deferredPayloadRefresh) {
          deferredPayloadRefresh = false;
          void get().loadPayloads();
        }
      }
    },

    cancelPayloads: async () => {
      try {
        await rpc('payloads.cancel');
      } catch (error) {
        get().pushToast('error', error instanceof Error ? error.message : String(error));
      }
    },

    importPayloadsFromDir: async (sourceDir) => {
      if (get().payloadUpdating || hasAutomaticPayloadUpdate(get())) throw new Error('切服资源正在更新中。');
      const res = await rpc<{ importedCount: number; profiles: ServerPayloadInfoDto[]; warnings?: string[] }>(
        'payloads.importFromDir',
        { sourceDir },
      );
      if (!res.importedCount) {
        get().pushToast('warn', res.warnings?.[0] || '未找到可导入的切服资源，请检查目录。');
        return 0;
      }
      set({ payloads: res.profiles, payloadProgress: {} });
      const message = `已导入 ${res.importedCount} 个渠道切服资源。`;
      if (res.warnings?.length) get().pushToast('warn', message + res.warnings[0]);
      else get().pushToast('success', message);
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
      applyBoot(boot, true);
      return res;
    },

    loadDashboard: async (iconName) => {
      try {
        const previous = get().dashboards[iconName];
        const dash = await rpc<GameDashboardDto>('dashboard.get', { iconName });
        if (get().dashboards[iconName] !== previous) return;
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
        return true;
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
        return false;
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
      // The panel uses one global preference. Do not wait for the host's file write
      // or let late dashboard data collapse a panel the user just opened.
      const request = ++expansionRequest;
      const previous = get().settings?.gameDataExpanded ?? get().dashboards[iconName]?.expanded ?? false;
      const apply = (value: boolean) => set((s) => ({
        settings: s.settings ? { ...s.settings, gameDataExpanded: value } : s.settings,
      }));
      apply(expanded);
      try {
        const dash = await rpc<GameDashboardDto>('dashboard.setExpanded', { iconName, expanded });
        if (request !== expansionRequest) return;
        if (expanded && dash.supportsGameData && !dash.hasData && !dash.needsSkylandLogin) {
          void get().refreshDashboard(iconName, false);
        }
      } catch (err) {
        if (request !== expansionRequest) return;
        apply(previous);
        get().pushToast('warn', err instanceof Error ? err.message : String(err));
      }
    },

    loadSignStates: () => {
      if (signStateRequest) return signStateRequest;
      const previous = get();
      const request = Promise.allSettled([
        rpc<SignProviderStateDto>('sign.getSkyland').then((skylandState) => {
          if (signStateRequest === request && previous.skylandState === get().skylandState) set({ skylandState });
        }),
        rpc<SignProviderStateDto>('sign.getSkport').then((skportState) => {
          if (signStateRequest === request && previous.skportState === get().skportState) set({ skportState });
        }),
      ]).then(() => {
        if (signStateRequest === request) signStateRequest = undefined;
      });
      signStateRequest = request;
      return request;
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

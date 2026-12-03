import { create } from 'zustand';
import { onBridgeEvent, rpc } from '../bridge/client';
import type {
  AccountStateDto,
  AppSettingsDto,
  BootStateDto,
  GameChannelDto,
  GameItemDto,
  GameMediaDto,
  GameStatusDto,
  ImportLegacyOptions,
  ImportLegacyResultDto,
  LegacyDetectionDto,
  OperationProgressEvent,
  PayloadProgressEvent,
  ServerPayloadInfoDto,
  ToastMessage,
  WindowStateDto,
} from '../bridge/types';
import { applyThemeCssVars, resolveThemeTokens } from '../theme/gameThemes';

export type ModalKind =
  | null
  | 'addGame'
  | 'accounts'
  | 'gameSettings'
  | 'globalSettings'
  | 'migrationPrompt';

export type GlobalSettingsTab =
  | 'general'
  | 'migration'
  | 'payloads'
  | 'appearance'
  | 'logs'
  | 'about';

interface LauncherState {
  booted: boolean;
  bootError: string;
  settings: AppSettingsDto | null;
  games: GameItemDto[];
  channels: GameChannelDto[];
  migration: LegacyDetectionDto | null;
  selectedIconName: string;
  selectedAccountId: string;
  statuses: Record<string, GameStatusDto>;
  media: Record<string, GameMediaDto>;
  accounts: Record<string, AccountStateDto>;
  payloads: ServerPayloadInfoDto[];
  payloadProgress: Record<string, PayloadProgressEvent>;
  speedHistory: Record<string, number[]>;
  launchBusy: Record<string, boolean>;
  windowState: WindowStateDto;
  modal: ModalKind;
  globalSettingsTab: GlobalSettingsTab;
  toasts: ToastMessage[];

  bootstrap: () => Promise<void>;
  selectGame: (iconName: string) => Promise<void>;
  refreshStatus: (iconName: string) => Promise<void>;
  refreshMedia: (iconName: string, force?: boolean) => Promise<void>;
  loadAccounts: (iconName: string) => Promise<void>;
  setSelectedAccountId: (accountId: string) => void;
  launchGame: (iconName: string) => Promise<void>;
  startUpdate: (iconName: string) => Promise<void>;
  pauseUpdate: (iconName: string) => Promise<void>;
  startPreload: (iconName: string) => Promise<void>;
  startRepair: (iconName: string) => Promise<void>;
  clearCache: (iconName: string) => Promise<void>;
  addGame: (iconName: string) => Promise<void>;
  removeGame: (iconName: string) => Promise<void>;
  reorderGames: (iconNames: string[]) => Promise<void>;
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
  updatePayloads: (iconNames: string[], force?: boolean) => Promise<void>;
  cancelPayloads: () => Promise<void>;
  importPayloadsFromDir: (sourceDir: string) => Promise<void>;
  dismissMigration: () => Promise<void>;
  importMigration: (options: ImportLegacyOptions) => Promise<ImportLegacyResultDto>;
  openModal: (modal: ModalKind, tab?: GlobalSettingsTab) => void;
  closeModal: () => void;
  pushToast: (kind: ToastMessage['kind'], message: string) => void;
  dismissToast: (id: string) => void;
}

let eventsWired = false;

export const useLauncherStore = create<LauncherState>((set, get) => {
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
  }

  return {
    booted: false,
    bootError: '',
    settings: null,
    games: [],
    channels: [],
    migration: null,
    selectedIconName: '',
    selectedAccountId: '',
    statuses: {},
    media: {},
    accounts: {},
    payloads: [],
    payloadProgress: {},
    speedHistory: {},
    launchBusy: {},
    windowState: { isMaximized: false, isElevated: false },
    modal: null,
    globalSettingsTab: 'general',
    toasts: [],

    bootstrap: async () => {
      wireEvents();
      try {
        const boot = await rpc<BootStateDto>('app.getBootState');
        const selected = boot.selectedIconName || boot.games[0]?.iconName || '';
        set({
          booted: true,
          bootError: '',
          settings: boot.settings,
          games: boot.games,
          channels: boot.channels,
          migration: boot.migration,
          selectedIconName: selected,
          windowState: boot.windowState,
          modal: boot.migration?.shouldPromptImport ? 'migrationPrompt' : null,
        });
        syncTheme();

        if (selected) {
          await get().selectGame(selected);
        }
        void get().loadPayloads();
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

      const [cachedStatus, cachedMedia, accState] = await Promise.all([
        rpc<GameStatusDto>('games.getStatus', { iconName }),
        rpc<GameMediaDto>('media.getCached', { iconName }),
        rpc<AccountStateDto>('accounts.getState', { iconName }),
      ]);

      const enabledAccs = accState.accounts.filter((a) => a.isEnabled);
      const defaultOrFirst =
        enabledAccs.find((a) => a.id === accState.defaultAccountId)?.id ??
        enabledAccs[0]?.id ??
        '';

      set((s) => ({
        statuses: { ...s.statuses, [iconName]: cachedStatus },
        media: { ...s.media, [iconName]: cachedMedia },
        accounts: { ...s.accounts, [iconName]: accState },
        selectedAccountId:
          s.selectedIconName === iconName ? defaultOrFirst : s.selectedAccountId,
      }));

      void get().refreshStatus(iconName);
      void get().refreshMedia(iconName, false);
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

    loadAccounts: async (iconName) => {
      const accState = await rpc<AccountStateDto>('accounts.getState', { iconName });
      const enabledAccs = accState.accounts.filter((a) => a.isEnabled);
      const defaultOrFirst =
        enabledAccs.find((a) => a.id === accState.defaultAccountId)?.id ??
        enabledAccs[0]?.id ??
        '';
      set((s) => ({
        accounts: { ...s.accounts, [iconName]: accState },
        selectedAccountId:
          s.selectedIconName === iconName ? defaultOrFirst : s.selectedAccountId,
      }));
    },

    setSelectedAccountId: (accountId) => set({ selectedAccountId: accountId }),

    launchGame: async (iconName) => {
      const { selectedAccountId, launchBusy } = get();
      if (launchBusy[iconName]) return;
      set((s) => ({ launchBusy: { ...s.launchBusy, [iconName]: true } }));
      try {
        await rpc('games.launch', { iconName, accountId: selectedAccountId });
        const games = await rpc<GameItemDto[]>('games.list');
        set({ games });
        await get().refreshStatus(iconName);
      } catch (err) {
        get().pushToast('error', err instanceof Error ? err.message : String(err));
      } finally {
        set((s) => ({ launchBusy: { ...s.launchBusy, [iconName]: false } }));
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
      await rpc('games.pauseUpdate', { iconName });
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
        set({ games, channels, modal: null });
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
    },

    dismissMigration: async () => {
      await rpc('migration.dismiss');
      set((s) => ({
        modal: s.modal === 'migrationPrompt' ? null : s.modal,
        migration: s.migration ? { ...s.migration, shouldPromptImport: false } : null,
      }));
    },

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
      return res;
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

import { rpc, RpcError } from '../../bridge/client';
import type {
  AppSettingsDto,
  GameChannelDto,
  GameItemDto,
  GameMediaDto,
  GameStatusDto,
  ImportedToolIconDto,
  MissingServerPayloadErrorData,
  ToolCatalogStateDto,
  ToolMutationResultDto,
  WebsiteIconProbeDto,
} from '../../bridge/types';
import {
  beginGameTask,
  finishPending,
  forgetPaused,
  markPausing,
  runningUpdateId,
  type GameTaskKind,
} from '../downloadTasks';
import { resolveEffectiveAccountId } from './accountSlice';
import type { LauncherGet, LauncherRuntime, LauncherSet, LauncherState } from './types';

export type GameSlice = Pick<
  LauncherState,
  | 'settings'
  | 'games'
  | 'channels'
  | 'selectedIconName'
  | 'statuses'
  | 'media'
  | 'toolStates'
  | 'speedHistory'
  | 'launchBusy'
  | 'stopBusy'
  | 'selectGame'
  | 'refreshStatus'
  | 'refreshMedia'
  | 'setCustomVideo'
  | 'launchGame'
  | 'stopGame'
  | 'startUpdate'
  | 'pauseUpdate'
  | 'startPreload'
  | 'startRepair'
  | 'clearCache'
  | 'addGame'
  | 'removeGame'
  | 'reorderGames'
  | 'loadToolState'
  | 'probeToolWebsite'
  | 'importToolIcon'
  | 'addBuiltInTool'
  | 'addCustomTool'
  | 'removeTool'
  | 'reorderTools'
  | 'refreshCustomToolIcon'
  | 'resetTools'
  | 'updateGameSettings'
  | 'updateSettings'
>;

export function createGameSlice(
  set: LauncherSet,
  get: LauncherGet,
  rt: LauncherRuntime,
): GameSlice {
  async function runGameTask(iconName: string, kind: GameTaskKind) {
    const task = beginGameTask(kind, iconName, rt.installation(iconName));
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
    settings: null,
    games: [],
    channels: [],
    selectedIconName: '',
    statuses: {},
    media: {},
    toolStates: {},
    speedHistory: {},
    launchBusy: {},
    stopBusy: {},

    selectGame: async (iconName) => {
      if (get().selectedIconName !== iconName) {
        set({ selectedIconName: iconName });
        rt.syncTheme();
        void rpc('games.select', { iconName }).catch((err) => {
          get().pushToast('warn', err instanceof Error ? err.message : String(err));
        });
      } else if (get().statuses[iconName] && get().media[iconName] &&
                 get().accounts[iconName] && get().dashboards[iconName] &&
                 Date.now() - (rt.refreshedAt.get('status:' + iconName) ?? -Infinity) < 15_000) {
        return;
      }
      await rt.loadSelection(iconName);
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

    launchGame: async (iconName) => {
      const { games, launchBusy, stopBusy } = get();
      if (launchBusy[iconName] || stopBusy[iconName]) return;
      set((s) => ({ launchBusy: { ...s.launchBusy, [iconName]: true } }));
      try {
        const game = games.find((g) => g.iconName === iconName);
        let accountId = '';
        if (game?.supportsAccountSwitch && game.accountSwitchEnabled) {
          await rt.accountDefaultChanges.get(iconName);
          const accountRead = rt.accountReads.get(iconName);
          if (accountRead || !get().accounts[iconName]) {
            await (accountRead ?? get().loadAccounts(iconName));
          }
          const { accounts, selectedAccountIds } = get();
          accountId = resolveEffectiveAccountId(accounts[iconName], selectedAccountIds[iconName]);
        }
        await rpc('games.launch', { iconName, accountId });
        const [nextGames] = await Promise.all([
          rpc<GameItemDto[]>('games.list'),
          rt.refreshCachedStatus(iconName),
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
        await rt.refreshCachedStatus(iconName);
        set((s) => ({ stopBusy: { ...s.stopBusy, [iconName]: false } }));
      }
    },

    startUpdate: (iconName) => runGameTask(iconName, 'update'),

    pauseUpdate: async (iconName) => {
      if (rt.pendingPauses.has(iconName)) return;
      rt.pendingPauses.add(iconName);
      const id = runningUpdateId(iconName, rt.installation(iconName));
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
        rt.pendingPauses.delete(iconName);
      }
    },

    startPreload: (iconName) => runGameTask(iconName, 'preload'),

    startRepair: (iconName) => runGameTask(iconName, 'repair'),

    clearCache: async (iconName) => {
      try {
        const deleted = await rpc<boolean>('games.clearCache', { iconName });
        forgetPaused(iconName, rt.installation(iconName));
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
        rt.refreshedAt.delete(kind + ':' + iconName);
        rt.refreshes.delete(kind + ':' + iconName);
      }
      rt.selections.delete(iconName);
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
      rt.syncTheme();
      if (typeof patch.showGameData === 'boolean') {
        const current = get().selectedIconName;
        if (current) {
          void get().loadDashboard(current);
        }
      }
    },
  };
}

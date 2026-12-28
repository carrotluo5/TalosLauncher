import { create } from 'zustand';
import { rpc } from '../bridge/client';
import type { BootStateDto, GameMediaDto, GameStatusDto } from '../bridge/types';
import { applyThemeCssVars, resolveThemeTokens } from '../theme/gameThemes';
import { createAccountSlice } from './slices/accountSlice';
import { wireBridgeEvents } from './slices/bridgeEvents';
import { createDashboardSignSlice } from './slices/dashboardSignSlice';
import { createGameSlice } from './slices/gameSlice';
import { createPayloadMigrationSlice } from './slices/payloadMigrationSlice';
import type { LauncherRuntime, LauncherState } from './slices/types';

export type { GlobalSettingsTab, ModalKind } from './slices/types';
export { canLaunchWithAccount, resolveEffectiveAccountId } from './slices/accountSlice';
export { hasAutomaticPayloadUpdate } from './slices/payloadMigrationSlice';

export const useLauncherStore = create<LauncherState>((set, get) => {
  const rt: LauncherRuntime = {
    accountReads: new Map(),
    accountDefaultChanges: new Map(),
    pendingPauses: new Set(),
    deferredPayloadRefresh: false,
    payloadRead: undefined,
    expansionRequest: 0,
    bootRequest: undefined,
    signStateRequest: undefined,
    selections: new Map(),
    refreshes: new Map(),
    refreshedAt: new Map(),

    syncTheme: () => {
      const { settings, games, selectedIconName } = get();
      const active = games.find((g) => g.iconName === selectedIconName);
      const tokens = resolveThemeTokens(settings?.accentMode, active?.family);
      applyThemeCssVars(tokens);
    },

    // Only automatic network refreshes use this short cache. Always re-check the
    // local process and account when switching, and never delay an explicit action.
    refreshIfDue: (key, ttl, refresh) => {
      if (rt.refreshes.has(key) || Date.now() - (rt.refreshedAt.get(key) ?? -Infinity) < ttl) return;
      const request = refresh().then((ok) => {
        if (ok && rt.refreshes.get(key) === request) rt.refreshedAt.set(key, Date.now());
      }).finally(() => {
        if (rt.refreshes.get(key) === request) rt.refreshes.delete(key);
      });
      rt.refreshes.set(key, request);
    },

    refreshCachedStatus: async (iconName) => {
      try {
        const previous = get().statuses[iconName];
        const status = await rpc<GameStatusDto>('games.getStatus', { iconName });
        if (get().statuses[iconName] === previous)
          set((s) => ({ statuses: { ...s.statuses, [iconName]: status } }));
      } catch {
        // The host will publish the next available status update.
      }
    },

    loadSelection: (iconName, initial) => {
      const pending = rt.selections.get(iconName);
      if (pending) return pending;

      // Each module paints as soon as its local data is available. A failed
      // dashboard or a slow account lookup must not block the other modules.
      const status = initial?.status ? Promise.resolve() : rt.refreshCachedStatus(iconName);
      const media = initial?.media || get().media[iconName] ? Promise.resolve() :
        rpc<GameMediaDto>('media.getCached', { iconName }).then((value) => {
          if (!get().media[iconName]) set((s) => ({ media: { ...s.media, [iconName]: value } }));
        }).catch(() => {});
      const dashboard = initial?.dashboard ? Promise.resolve() : get().loadDashboard(iconName);
      const accounts = initial?.accounts ? Promise.resolve() :
        rt.accountReads.get(iconName) ?? get().loadAccounts(iconName);

      const request = Promise.allSettled([
        status.then(() => rt.refreshIfDue('status:' + iconName, 15_000, () => get().refreshStatus(iconName))),
        media.then(() => rt.refreshIfDue('media:' + iconName, 60_000, () => get().refreshMedia(iconName))),
        dashboard.then(() => {
          const dash = get().dashboards[iconName];
          if (dash?.visible && (get().settings?.gameDataExpanded ?? dash.expanded) && dash.supportsGameData) {
            rt.refreshIfDue('dashboard:' + iconName, 30_000, () => get().refreshDashboard(iconName));
          }
        }),
        accounts,
      ]).then(() => {
        if (rt.selections.get(iconName) === request) rt.selections.delete(iconName);
      });
      rt.selections.set(iconName, request);
      return request;
    },

    applyBoot: (boot, importing = false) => {
      const selected = boot.selectedIconName || boot.games[0]?.iconName || '';
      const data = boot.selectedGameData;
      const prompt = boot.migration?.shouldPromptImport
        ? 'migrationPrompt'
        : boot.shouldPromptPayloadOnboarding ? 'payloadOnboarding' : null;
      if (importing) {
        rt.selections.clear();
        rt.refreshes.clear();
        rt.refreshedAt.clear();
        rt.accountReads.clear();
        rt.signStateRequest = undefined;
      }
      set({
        booted: true,
        bootError: '',
        settings: boot.settings,
        games: boot.games,
        channels: boot.channels,
        migration: boot.migration,
        payloads: boot.payloads ?? [],
        selectedIconName: selected,
        windowState: boot.windowState,
        modal: importing ? get().modal : prompt,
        statuses: data?.status ? { [selected]: data.status } : {},
        dashboards: data?.dashboard ? { [selected]: data.dashboard } : {},
        media: data?.media ? { [selected]: data.media } : {},
        accounts: data?.accounts ? { [selected]: data.accounts } : {},
        selectedAccountIds: {},
        skylandState: null,
        skportState: null,
      });
      rt.syncTheme();
      if (selected) void rt.loadSelection(selected, data);
      if (!boot.payloads) void get().loadPayloads();
      void get().loadSignStates();
    },

    saveAccountState: () => {},

    installation: (iconName) =>
      get().games.find((g) => g.iconName === iconName)?.rootPath ||
      get().statuses[iconName]?.installPath || '',
  };

  return {
    booted: false,
    bootError: '',
    windowState: { isMaximized: false, isElevated: false },
    modal: null,
    globalSettingsTab: 'general',
    availableUpdate: null,
    toasts: [],

    ...createAccountSlice(set, get, rt),
    ...createGameSlice(set, get, rt),
    ...createPayloadMigrationSlice(set, get, rt),
    ...createDashboardSignSlice(set, get, rt),

    bootstrap: () => {
      if (rt.bootRequest) return rt.bootRequest;
      if (get().booted && !get().bootError) return Promise.resolve();
      wireBridgeEvents(set, get, rt);
      set({ booted: false, bootError: '' });
      rt.bootRequest = rpc<BootStateDto>('app.getBootState')
        .then((boot) => rt.applyBoot(boot))
        .catch((err) => set({
          booted: true,
          bootError: err instanceof Error ? err.message : String(err),
        }))
        .finally(() => { rt.bootRequest = undefined; });
      return rt.bootRequest;
    },

    openModal: (modal, tab) =>
      set((s) => ({
        modal,
        globalSettingsTab: tab ?? s.globalSettingsTab,
      })),

    closeModal: () => set({ modal: null }),

    setAvailableUpdate: (info) => set({ availableUpdate: info }),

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

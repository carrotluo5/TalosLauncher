import { rpc } from '../../bridge/client';
import type {
  GameDashboardDto,
  SignProviderStateDto,
  SignRunResultDto,
  SkylandQrLoginDto,
  SkylandQrPollDto,
} from '../../bridge/types';
import type { LauncherGet, LauncherRuntime, LauncherSet, LauncherState } from './types';

export type DashboardSignSlice = Pick<
  LauncherState,
  | 'dashboards'
  | 'skylandState'
  | 'skportState'
  | 'signBusy'
  | 'signTab'
  | 'loadDashboard'
  | 'refreshDashboard'
  | 'switchDashboardRole'
  | 'setDashboardExpanded'
  | 'loadSignStates'
  | 'openSignHub'
  | 'setSignTab'
  | 'signNow'
  | 'updateSignSettings'
  | 'addSignTokens'
  | 'removeSignToken'
  | 'clearSignTokens'
  | 'clearSignLogs'
  | 'createSkylandQr'
  | 'pollSkylandQr'
  | 'sendSkylandCode'
  | 'loginSkylandCode'
  | 'loginSkylandPassword'
  | 'loginSkportPassword'
>;

export function createDashboardSignSlice(
  set: LauncherSet,
  get: LauncherGet,
  rt: LauncherRuntime,
): DashboardSignSlice {
  return {
    dashboards: {},
    skylandState: null,
    skportState: null,
    signBusy: { skyland: false, skport: false },
    signTab: 'skyland',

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
      const request = ++rt.expansionRequest;
      const previous = get().settings?.gameDataExpanded ?? get().dashboards[iconName]?.expanded ?? false;
      const apply = (value: boolean) => set((s) => ({
        settings: s.settings ? { ...s.settings, gameDataExpanded: value } : s.settings,
      }));
      apply(expanded);
      try {
        const dash = await rpc<GameDashboardDto>('dashboard.setExpanded', { iconName, expanded });
        if (request !== rt.expansionRequest) return;
        if (expanded && dash.supportsGameData && !dash.hasData && !dash.needsSkylandLogin) {
          void get().refreshDashboard(iconName, false);
        }
      } catch (err) {
        if (request !== rt.expansionRequest) return;
        apply(previous);
        get().pushToast('warn', err instanceof Error ? err.message : String(err));
      }
    },

    loadSignStates: () => {
      if (rt.signStateRequest) return rt.signStateRequest;
      const previous = get();
      const request = Promise.allSettled([
        rpc<SignProviderStateDto>('sign.getSkyland').then((skylandState) => {
          if (rt.signStateRequest === request && previous.skylandState === get().skylandState) set({ skylandState });
        }),
        rpc<SignProviderStateDto>('sign.getSkport').then((skportState) => {
          if (rt.signStateRequest === request && previous.skportState === get().skportState) set({ skportState });
        }),
      ]).then(() => {
        if (rt.signStateRequest === request) rt.signStateRequest = undefined;
      });
      rt.signStateRequest = request;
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
  };
}

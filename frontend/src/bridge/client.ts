import type { BootStateDto, GameMediaDto, GameStatusDto } from './types';

interface WebView2Bridge {
  postMessage: (message: unknown) => void;
  addEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void;
  removeEventListener: (type: 'message', listener: (event: MessageEvent) => void) => void;
}

declare global {
  interface Window {
    chrome?: {
      webview?: WebView2Bridge;
    };
  }
}

interface PendingCall {
  resolve: (data: unknown) => void;
  reject: (error: Error) => void;
}

type EventListener = (payload: unknown) => void;

const pending = new Map<string, PendingCall>();
const eventListeners = new Map<string, Set<EventListener>>();
let rpcSeq = 0;
let initialized = false;

export const isWebView2 = (): boolean =>
  typeof window !== 'undefined' && Boolean(window.chrome?.webview);

function ensureInitialized(): void {
  if (initialized) return;
  initialized = true;

  const wv = window.chrome?.webview;
  if (!wv) return;

  wv.addEventListener('message', (event: MessageEvent) => {
    let msg: Record<string, unknown>;
    try {
      msg = typeof event.data === 'string'
        ? (JSON.parse(event.data) as Record<string, unknown>)
        : (event.data as Record<string, unknown>);
    } catch {
      return;
    }

    if (!msg || typeof msg !== 'object') return;

    if (typeof msg.id === 'string' && msg.id.length > 0) {
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      if (msg.ok) {
        entry.resolve(msg.data);
      } else {
        entry.reject(new Error(typeof msg.error === 'string' ? msg.error : 'RPC 调用失败'));
      }
      return;
    }

    if (typeof msg.event === 'string' && msg.event.length > 0) {
      const set = eventListeners.get(msg.event);
      if (!set) return;
      for (const listener of set) {
        try {
          listener(msg.payload);
        } catch {
          // Isolate listener failures.
        }
      }
    }
  });
}

export function onBridgeEvent<T = unknown>(
  eventName: string,
  handler: (payload: T) => void,
): () => void {
  ensureInitialized();
  let set = eventListeners.get(eventName);
  if (!set) {
    set = new Set();
    eventListeners.set(eventName, set);
  }
  const wrapped = handler as EventListener;
  set.add(wrapped);
  return () => {
    set?.delete(wrapped);
  };
}

export async function rpc<T = unknown>(method: string, params?: Record<string, unknown>): Promise<T> {
  ensureInitialized();

  const wv = window.chrome?.webview;
  if (!wv) {
    return mockRpc(method, params) as T;
  }

  const id = `rpc_${++rpcSeq}_${Date.now()}`;
  const promise = new Promise<T>((resolve, reject) => {
    pending.set(id, {
      resolve: resolve as (data: unknown) => void,
      reject,
    });
  });

  wv.postMessage({ id, method, params: params ?? {} });
  return promise;
}

// Browser preview fallback when inspecting UI outside WebView2.
function mockRpc(method: string, params?: Record<string, unknown>): unknown {
  if (method === 'app.getBootState') {
    const boot: BootStateDto = {
      selectedIconName: 'Endfield',
      windowState: { isMaximized: false, isElevated: false },
      settings: {
        language: 'zh-CN',
        closeAfterLaunch: false,
        hideToTrayOnLaunch: false,
        showTrayIcon: false,
        minimizeToTray: false,
        checkGameUpdates: true,
        archiveLauncherImages: false,
        hideToolSidebar: false,
        useHardLink: false,
        accentMode: 'game',
        enableVideoBackground: true,
        requireAdminOnStartup: false,
        customVideoBgPaths: {},
        selectedIconName: 'Endfield',
        isElevated: false,
        appVersion: '0.1.0',
        configDir: 'C:\\Users\\Preview\\AppData\\Local\\TalosLauncher',
        payloadDir: 'D:\\TalosLauncher\\load',
        logsDir: 'D:\\TalosLauncher\\logs',
      },
      migration: {
        configExists: true,
        configPath: 'C:\\Users\\Preview\\AppData\\Local\\XelLauncher\\config.json',
        configuredGamesCount: 8,
        configuredInstalledGamesCount: 2,
        accountBackupCount: 3,
        hasPlaytime: true,
        hasCovers: true,
        detectedLoadPath: 'D:\\Software\\GameTools\\XelLauncher\\load',
        detectedLoadChannels: ['ArkOfficial', 'ArkBilibili', 'EndOfficial', 'EndBilibili', 'EndGlobal', 'EndPlay', 'EndSteam'],
        hasEndSteam: true,
        alreadyImportedAtUtc: '',
        shouldPromptImport: false,
      },
      channels: [],
      games: [
        {
          iconName: 'Endfield',
          displayName: '明日方舟：终末地（官服）',
          labelZh: '明日方舟：终末地（官服）',
          labelEn: 'Endfield (Official)',
          family: 'Endfield',
          gameId: 'Endfield',
          channel: 'Official',
          channelLabel: 'Official',
          rootPath: 'D:\\Hypergryph Launcher\\games\\Arknights Endfield',
          localVersion: '1.7.2',
          accountSwitchEnabled: true,
          customLaunchArgsEnabled: false,
          customLaunchArgs: '',
          independentChannelClient: false,
          linkedClientGroupId: '',
          supportsGameManagement: true,
          supportsAccountSwitch: true,
          supportsPayloadUpdate: true,
          iconUrl: '',
          fallbackCoverUrl: '',
          roundIconCorners: false,
          playtimeText: '12.4 小时',
          tools: [
            { id: 'ef-yituliu', name: '终末地一图流', url: 'https://ef.yituliu.cn/', iconUrl: '', builtIn: true },
            { id: 'warfarin', name: 'Warfarin Wiki', url: 'https://warfarin.wiki', iconUrl: '', builtIn: true },
          ],
        },
        {
          iconName: 'Arknights',
          displayName: '明日方舟（官服）',
          labelZh: '明日方舟（官服）',
          labelEn: 'Arknights (Official)',
          family: 'Arknights',
          gameId: 'Arknights',
          channel: 'Official',
          channelLabel: 'Official',
          rootPath: '',
          localVersion: '',
          accountSwitchEnabled: true,
          customLaunchArgsEnabled: false,
          customLaunchArgs: '',
          independentChannelClient: false,
          linkedClientGroupId: '',
          supportsGameManagement: true,
          supportsAccountSwitch: true,
          supportsPayloadUpdate: true,
          iconUrl: '',
          fallbackCoverUrl: '',
          roundIconCorners: false,
          playtimeText: '0 小时',
          tools: [
            { id: 'prts', name: 'PRTS Wiki', url: 'https://prts.wiki', iconUrl: '', builtIn: true },
          ],
        },
      ],
    };
    return boot;
  }

  if (method === 'games.getStatus' || method === 'games.refreshStatus') {
    const iconName = (params?.iconName as string) || 'Endfield';
    const st: GameStatusDto = {
      iconName,
      state: iconName === 'Endfield' ? 'ready' : 'notInstalled',
      isInstalled: iconName === 'Endfield',
      hasUpdate: false,
      hasPreload: false,
      preloadCompleted: false,
      isRunning: false,
      canPause: false,
      localVersion: iconName === 'Endfield' ? '1.7.2' : '',
      remoteVersion: '1.7.2',
      preloadVersion: '',
      installPath: '',
      sharedRootMode: 'Shared',
      detectedBaseChannel: 'Official',
      isSharedRoot: true,
      sharedChannels: ['Official', 'Global', 'Bilibili'],
      playtimeText: '12.4 小时',
      progressPercent: 0,
      downloadedBytes: 0,
      totalBytes: 0,
      speedBytesPerSec: 0,
      operationStage: '',
      errorMessage: '',
    };
    return st;
  }

  if (method === 'media.getCached' || method === 'media.refresh') {
    const iconName = (params?.iconName as string) || 'Endfield';
    const m: GameMediaDto = {
      iconName,
      coverUrl: '',
      customVideoUrl: '',
      isVideoEnabled: false,
      banners: [],
      notices: [
        { category: '活动', title: '「谷地测试」版本前瞻特别通讯回放现已上线', date: '12/03', jumpUrl: 'https://endfield.hypergryph.com' },
        { category: '公告', title: '1.7.2 版本客户端资源更新及多服兼容优化说明', date: '11/28', jumpUrl: 'https://endfield.hypergryph.com' },
      ],
    };
    return m;
  }

  if (method === 'accounts.getState') {
    return {
      iconName: (params?.iconName as string) || 'Endfield',
      supported: true,
      enabled: true,
      sdkIdentified: true,
      defaultAccountId: 'A1',
      accounts: [{ id: 'A1', remark: '主账号', isDefault: true, isEnabled: true, hasSnapshot: true }],
    };
  }

  if (method === 'payloads.list') return [];
  if (method === 'logs.get') return '[Preview Mode] TalosLauncher UI ready.';
  return {};
}

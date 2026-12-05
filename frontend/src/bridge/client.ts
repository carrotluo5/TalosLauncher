import type {
  BootStateDto,
  GameChannelDto,
  GameDashboardDto,
  GameItemDto,
  GameMediaDto,
  GameStatusDto,
  ServerPayloadInfoDto,
  SignProviderStateDto,
  ToolCatalogStateDto,
  ToolLinkDto,
  WebsiteIconProbeDto,
} from './types';

export class RpcError extends Error {
  readonly code?: string;
  readonly data?: unknown;

  constructor(message: string, code?: string, data?: unknown) {
    super(message);
    this.name = 'RpcError';
    this.code = code;
    this.data = data;
  }
}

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
        entry.reject(
          new RpcError(
            typeof msg.error === 'string' ? msg.error : 'RPC 调用失败',
            typeof msg.errorCode === 'string' ? msg.errorCode : undefined,
            msg.errorData,
          ),
        );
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

const PREVIEW_ENDFIELD_COVER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#385378"/>
          <stop offset="45%" stop-color="#5d7899"/>
          <stop offset="80%" stop-color="#b6a88f"/>
          <stop offset="100%" stop-color="#e2d18e"/>
        </linearGradient>
        <radialGradient id="sun" cx="68%" cy="28%" r="48%">
          <stop offset="0%" stop-color="#fff8b0" stop-opacity="0.92"/>
          <stop offset="45%" stop-color="#fdfc00" stop-opacity="0.28"/>
          <stop offset="100%" stop-color="#fdfc00" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="ridge1" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#2c3a4f"/>
          <stop offset="100%" stop-color="#45566d"/>
        </linearGradient>
        <linearGradient id="ridge2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1e2736" stop-opacity="0.88"/>
          <stop offset="100%" stop-color="#2b3648" stop-opacity="0.95"/>
        </linearGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#sky)"/>
      <rect width="1600" height="900" fill="url(#sun)"/>
      <circle cx="1090" cy="240" r="190" fill="none" stroke="#fdfc00" stroke-opacity="0.32" stroke-width="2"/>
      <circle cx="1090" cy="240" r="265" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="1.5" stroke-dasharray="10 14"/>
      <path d="M0 640 L260 510 L510 590 L820 430 L1140 540 L1410 420 L1600 500 L1600 900 L0 900 Z" fill="url(#ridge1)"/>
      <path d="M0 730 L340 620 L660 695 L980 560 L1320 650 L1600 585 L1600 900 L0 900 Z" fill="url(#ridge2)"/>
      <path d="M980 560 L1120 350 L1175 350 L1240 590 Z" fill="#232c3d"/>
      <rect x="1138" y="370" width="20" height="120" fill="#fdfc00" fill-opacity="0.72"/>
      <line x1="180" y1="180" x2="540" y2="180" stroke="#ffffff" stroke-opacity="0.22" stroke-width="1"/>
      <text x="180" y="168" fill="#ffffff" fill-opacity="0.38" font-family="Segoe UI,sans-serif" font-size="16" letter-spacing="8">TALOS-II // ENDFIELD INDUSTRIES</text>
    </svg>`,
  );

const PREVIEW_ARKNIGHTS_COVER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">
      <defs>
        <linearGradient id="akSky" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#193b5c"/>
          <stop offset="48%" stop-color="#28648f"/>
          <stop offset="100%" stop-color="#5ab4dc"/>
        </linearGradient>
        <radialGradient id="akGlow" cx="66%" cy="32%" r="45%">
          <stop offset="0%" stop-color="#aee8ff" stop-opacity="0.85"/>
          <stop offset="55%" stop-color="#22bbff" stop-opacity="0.25"/>
          <stop offset="100%" stop-color="#22bbff" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#akSky)"/>
      <rect width="1600" height="900" fill="url(#akGlow)"/>
      <polygon points="880,140 1260,360 1110,720 730,500" fill="none" stroke="#22bbff" stroke-opacity="0.34" stroke-width="2"/>
      <path d="M0 680 L300 540 L630 620 L950 470 L1300 560 L1600 450 L1600 900 L0 900 Z" fill="#172d44" fill-opacity="0.86"/>
      <text x="180" y="168" fill="#ffffff" fill-opacity="0.4" font-family="Segoe UI,sans-serif" font-size="16" letter-spacing="8">RHODES ISLAND // PRTS NEURAL</text>
    </svg>`,
  );

let mockShowGameData = true;
let mockGameDataExpanded = false;
const mockRunningGames = new Set<string>();
const mockRoleIdx: Record<string, number> = { Endfield: 0, Arknights: 0 };

const PREVIEW_BANNER_2 =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450">
      <defs>
        <linearGradient id="b2" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#3a2f66"/>
          <stop offset="55%" stop-color="#6b458f"/>
          <stop offset="100%" stop-color="#e3a65d"/>
        </linearGradient>
      </defs>
      <rect width="800" height="450" fill="url(#b2)"/>
      <circle cx="580" cy="150" r="95" fill="#fdfc00" fill-opacity="0.28"/>
      <text x="56" y="210" fill="#ffffff" font-family="Segoe UI,sans-serif" font-size="34" font-weight="700">穿越甚大蘑境</text>
      <text x="56" y="255" fill="#fdfc00" font-family="Segoe UI,sans-serif" font-size="20">版本前瞻特别通讯 · 02</text>
    </svg>`,
  );

const PREVIEW_BANNER_3 =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450">
      <defs>
        <linearGradient id="b3" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#173842"/>
          <stop offset="60%" stop-color="#286875"/>
          <stop offset="100%" stop-color="#7cd4cf"/>
        </linearGradient>
      </defs>
      <rect width="800" height="450" fill="url(#b3)"/>
      <polygon points="560,60 720,240 480,380" fill="#22bbff" fill-opacity="0.26"/>
      <text x="56" y="210" fill="#ffffff" font-family="Segoe UI,sans-serif" font-size="34" font-weight="700">森空岛每日签到联动</text>
      <text x="56" y="255" fill="#aef4ff" font-family="Segoe UI,sans-serif" font-size="20">多服智能共享管理 · 03</text>
    </svg>`,
  );

const MOCK_CHANNEL_CATALOG: Omit<GameChannelDto, 'isConfigured'>[] = [
  {
    iconName: 'Endfield',
    storeName: 'Endfield',
    labelZh: '明日方舟：终末地（官服）',
    labelEn: 'Endfield (Official)',
    family: 'Endfield',
    gameId: 'Endfield',
    channel: 'Official',
    channelLabel: '官服',
    compatibilityGroup: 'EndfieldMainland',
    iconUrl: '',
    fallbackCoverUrl: PREVIEW_ENDFIELD_COVER,
    roundIconCorners: false,
    supportsGameManagement: true,
    supportsAccountSwitch: true,
    supportsPayloadUpdate: true,
    isAvailable: true,
  },
  {
    iconName: 'BiliEndfield',
    storeName: 'BiliEndfield',
    labelZh: '明日方舟：终末地（B服）',
    labelEn: 'Endfield (Bilibili)',
    family: 'Endfield',
    gameId: 'Endfield',
    channel: 'Bilibili',
    channelLabel: 'B服',
    compatibilityGroup: 'EndfieldMainland',
    iconUrl: '',
    fallbackCoverUrl: PREVIEW_ENDFIELD_COVER,
    roundIconCorners: false,
    supportsGameManagement: true,
    supportsAccountSwitch: true,
    supportsPayloadUpdate: true,
    isAvailable: true,
  },
  {
    iconName: 'GlobalEndfield',
    storeName: 'GlobalEndfield',
    labelZh: '明日方舟：终末地（国际服）',
    labelEn: 'Endfield (Global)',
    family: 'Endfield',
    gameId: 'Endfield',
    channel: 'Global',
    channelLabel: '国际服',
    compatibilityGroup: 'EndfieldGlobal',
    iconUrl: '',
    fallbackCoverUrl: PREVIEW_ENDFIELD_COVER,
    roundIconCorners: false,
    supportsGameManagement: true,
    supportsAccountSwitch: true,
    supportsPayloadUpdate: true,
    isAvailable: true,
  },
  {
    iconName: 'Arknights',
    storeName: 'Arknights',
    labelZh: '明日方舟（官服）',
    labelEn: 'Arknights (Official)',
    family: 'Arknights',
    gameId: 'Arknights',
    channel: 'Official',
    channelLabel: '官服',
    compatibilityGroup: 'ArknightsMainland',
    iconUrl: '',
    fallbackCoverUrl: PREVIEW_ARKNIGHTS_COVER,
    roundIconCorners: false,
    supportsGameManagement: true,
    supportsAccountSwitch: true,
    supportsPayloadUpdate: true,
    isAvailable: true,
  },
  {
    iconName: 'BiliArknights',
    storeName: 'BiliArknights',
    labelZh: '明日方舟（B服）',
    labelEn: 'Arknights (Bilibili)',
    family: 'Arknights',
    gameId: 'Arknights',
    channel: 'Bilibili',
    channelLabel: 'B服',
    compatibilityGroup: 'ArknightsMainland',
    iconUrl: '',
    fallbackCoverUrl: PREVIEW_ARKNIGHTS_COVER,
    roundIconCorners: false,
    supportsGameManagement: true,
    supportsAccountSwitch: true,
    supportsPayloadUpdate: true,
    isAvailable: true,
  },
];

function getMockBuiltInTools(iconName: string): ToolLinkDto[] {
  if (iconName === 'GlobalEndfield' || iconName === 'PlayEndfield' || iconName === 'SteamEndfield') {
    return [
      { id: 'endfieldtools', name: 'Endfield Tools', url: 'https://endfieldtools.dev/', iconUrl: '', builtIn: true, isEnabled: true },
    ];
  }
  if (iconName.includes('Endfield')) {
    return [
      { id: 'ef-yituliu', name: '终末地一图流', url: 'https://ef.yituliu.cn/', iconUrl: '', builtIn: true, isEnabled: true },
      { id: 'warfarin', name: 'Warfarin Wiki', url: 'https://warfarin.wiki', iconUrl: '', builtIn: true, isEnabled: true },
    ];
  }
  return [
    { id: 'arkntools', name: 'Arkntools', url: 'https://arkntools.app', iconUrl: '', builtIn: true, isEnabled: true },
    { id: 'prts', name: 'PRTS Wiki', url: 'https://prts.wiki', iconUrl: '', builtIn: true, isEnabled: true },
    { id: 'ark-yituliu', name: '一图流', url: 'https://ark.yituliu.cn', iconUrl: '', builtIn: true, isEnabled: true },
    { id: 'ark-penguin-stats', name: '企鹅物流', url: 'https://penguin-stats.cn/', iconUrl: '', builtIn: true, isEnabled: true },
    { id: 'ark-lubiao', name: '路标档案馆', url: 'https://www.lubiao.wiki/', iconUrl: '', builtIn: true, isEnabled: true },
  ];
}

const mockHiddenToolIds: Record<string, string[]> = {};
const mockCustomTools: Record<string, ToolLinkDto[]> = {};
const mockToolOrders: Record<string, string[]> = {};

function getMockToolCatalogState(iconName: string): ToolCatalogStateDto {
  const presets = getMockBuiltInTools(iconName);
  const hidden = new Set(mockHiddenToolIds[iconName] ?? []);
  const customTools = (mockCustomTools[iconName] ?? []).map((t) => ({ ...t }));
  const builtInTools = presets.map((t) => ({ ...t, isEnabled: !hidden.has(t.id) }));

  const canonicalActive = [
    ...builtInTools.filter((t) => t.isEnabled).map((t) => ({ ...t })),
    ...customTools.map((t) => ({ ...t, isEnabled: true })),
  ];
  const order = mockToolOrders[iconName] ?? [];
  const activeTools =
    order.length === 0
      ? canonicalActive
      : [...canonicalActive].sort((a, b) => {
          const ai = order.indexOf(a.id);
          const bi = order.indexOf(b.id);
          return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
        });

  return {
    iconName,
    activeTools,
    builtInTools,
    customTools,
  };
}

function syncMockGameTools(): void {
  mockGames = mockGames.map((g) => ({
    ...g,
    tools: getMockToolCatalogState(g.iconName).activeTools,
  }));
}

function buildMockSvgIconDataUrl(label: string, color = '#22D3EE'): string {
  const ch = (label || 'T').trim().slice(0, 1).toUpperCase();
  return (
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${color}"/><text x="32" y="42" text-anchor="middle" font-family="sans-serif" font-size="30" font-weight="800" fill="#0B0F17">${ch}</text></svg>`,
    )
  );
}

function createMockGameItem(ch: Omit<GameChannelDto, 'isConfigured'>): GameItemDto {
  const isEndfield = ch.family === 'Endfield';
  return {
    iconName: ch.iconName,
    displayName: ch.labelZh,
    labelZh: ch.labelZh,
    labelEn: ch.labelEn,
    family: ch.family,
    gameId: ch.gameId,
    channel: ch.channel,
    channelLabel: ch.channelLabel,
    rootPath: isEndfield ? 'D:\\Hypergryph Launcher\\games\\Arknights Endfield' : 'D:\\Games\\Arknights',
    localVersion: isEndfield ? '1.7.2' : '2.5.60',
    accountSwitchEnabled: true,
    customLaunchArgsEnabled: false,
    customLaunchArgs: '',
    independentChannelClient: false,
    linkedClientGroupId: '',
    supportsGameManagement: ch.supportsGameManagement,
    supportsAccountSwitch: ch.supportsAccountSwitch,
    supportsPayloadUpdate: ch.supportsPayloadUpdate,
    iconUrl: ch.iconUrl,
    fallbackCoverUrl: ch.fallbackCoverUrl,
    roundIconCorners: ch.roundIconCorners,
    playtimeText: isEndfield ? '本周 6.8 小时 · 总计 128.4 小时' : '本周 4.2 小时 · 总计 542.0 小时',
    tools: getMockToolCatalogState(ch.iconName).activeTools,
  };
}

const mockDefaultAccountIds: Record<string, string> = {};

const isFreshPreview =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('previewScenario') === 'fresh';

let mockPayloadOnboardingDismissed = !isFreshPreview;

let mockPayloads: ServerPayloadInfoDto[] = [
  {
    iconName: 'Endfield',
    payloadDirectoryName: 'EndOfficial',
    displayNameZh: '明日方舟：终末地（官服）',
    displayNameEn: 'Endfield (Official)',
    family: 'Endfield',
    version: isFreshPreview ? '' : '1.7.2',
    fileCount: isFreshPreview ? 0 : 14,
    totalBytes: isFreshPreview ? 0 : 14_580_000,
    updatedAtUtc: isFreshPreview ? '' : '2026-12-04T00:00:00Z',
    directoryExists: !isFreshPreview,
    autoUpdateEnabled: true,
    supportsOnlineUpdate: true,
    isCurrentVersion: !isFreshPreview,
  },
  {
    iconName: 'BiliEndfield',
    payloadDirectoryName: 'EndBilibili',
    displayNameZh: '明日方舟：终末地（B服）',
    displayNameEn: 'Endfield (Bilibili)',
    family: 'Endfield',
    version: isFreshPreview ? '' : '1.7.2',
    fileCount: isFreshPreview ? 0 : 28,
    totalBytes: isFreshPreview ? 0 : 198_730_000,
    updatedAtUtc: isFreshPreview ? '' : '2026-12-04T00:00:00Z',
    directoryExists: !isFreshPreview,
    autoUpdateEnabled: true,
    supportsOnlineUpdate: true,
    isCurrentVersion: !isFreshPreview,
  },
  {
    iconName: 'GlobalEndfield',
    payloadDirectoryName: 'EndGlobal',
    displayNameZh: '明日方舟：终末地（国际服）',
    displayNameEn: 'Endfield (Global)',
    family: 'Endfield',
    version: isFreshPreview ? '' : '1.7.2',
    fileCount: isFreshPreview ? 0 : 16,
    totalBytes: isFreshPreview ? 0 : 16_920_000,
    updatedAtUtc: isFreshPreview ? '' : '2026-12-04T00:00:00Z',
    directoryExists: !isFreshPreview,
    autoUpdateEnabled: true,
    supportsOnlineUpdate: true,
    isCurrentVersion: !isFreshPreview,
  },
  {
    iconName: 'PlayEndfield',
    payloadDirectoryName: 'EndPlay',
    displayNameZh: '明日方舟：终末地（GooglePlay）',
    displayNameEn: 'Endfield (Google Play)',
    family: 'Endfield',
    version: isFreshPreview ? '' : '1.7.2',
    fileCount: isFreshPreview ? 0 : 18,
    totalBytes: isFreshPreview ? 0 : 29_500_000,
    updatedAtUtc: isFreshPreview ? '' : '2026-12-04T00:00:00Z',
    directoryExists: !isFreshPreview,
    autoUpdateEnabled: true,
    supportsOnlineUpdate: true,
    isCurrentVersion: !isFreshPreview,
  },
  {
    iconName: 'Arknights',
    payloadDirectoryName: 'ArkOfficial',
    displayNameZh: '明日方舟（官服）',
    displayNameEn: 'Arknights (Official)',
    family: 'Arknights',
    version: isFreshPreview ? '' : '2.5.60',
    fileCount: isFreshPreview ? 0 : 10,
    totalBytes: isFreshPreview ? 0 : 9_770_000,
    updatedAtUtc: isFreshPreview ? '' : '2026-12-04T00:00:00Z',
    directoryExists: !isFreshPreview,
    autoUpdateEnabled: true,
    supportsOnlineUpdate: true,
    isCurrentVersion: !isFreshPreview,
  },
  {
    iconName: 'BiliArknights',
    payloadDirectoryName: 'ArkBilibili',
    displayNameZh: '明日方舟（B服）',
    displayNameEn: 'Arknights (Bilibili)',
    family: 'Arknights',
    version: isFreshPreview ? '' : '2.5.60',
    fileCount: isFreshPreview ? 0 : 24,
    totalBytes: isFreshPreview ? 0 : 194_380_000,
    updatedAtUtc: isFreshPreview ? '' : '2026-12-04T00:00:00Z',
    directoryExists: !isFreshPreview,
    autoUpdateEnabled: true,
    supportsOnlineUpdate: true,
    isCurrentVersion: !isFreshPreview,
  },
  {
    iconName: 'SteamEndfield',
    payloadDirectoryName: 'EndSteam',
    displayNameZh: '明日方舟：终末地（Steam）',
    displayNameEn: 'Endfield (Steam)',
    family: 'Endfield',
    version: '',
    fileCount: 0,
    totalBytes: 0,
    updatedAtUtc: '',
    directoryExists: false,
    autoUpdateEnabled: false,
    supportsOnlineUpdate: false,
    isCurrentVersion: false,
  },
];

let mockGames: GameItemDto[] = [
  createMockGameItem(MOCK_CHANNEL_CATALOG[0]),
  createMockGameItem(MOCK_CHANNEL_CATALOG[1]),
  createMockGameItem(MOCK_CHANNEL_CATALOG[3]),
];

function getMockChannels(): GameChannelDto[] {
  return MOCK_CHANNEL_CATALOG.map((ch) => ({
    ...ch,
    isConfigured: mockGames.some((g) => g.iconName === ch.iconName),
  }));
}

let mockSkyland: SignProviderStateDto = {
  provider: 'skyland',
  tokenCount: 1,
  maskedTokens: ['sk_9f2a••••••8d1c'],
  signEnabled: true,
  startupSignEnabled: false,
  lastAutoSignDate: '2026-12-04',
  logs: [
    '[2026-12-04 00:12:08] [森空岛] 自动签到完成：明日方舟 +1，终末地 +1。',
    '[2026-12-03 08:40:15] [森空岛] Token 校验有效，共 1 个账号。',
  ],
};

let mockSkport: SignProviderStateDto = {
  provider: 'skport',
  tokenCount: 0,
  maskedTokens: [],
  signEnabled: false,
  startupSignEnabled: false,
  lastAutoSignDate: '',
  logs: ['[2026-12-04 00:05:00] [SKPORT] 当前未配置 Token，可在下方登录或导入。'],
};

function buildMockDashboard(iconName: string): GameDashboardDto {
  const isEndfield = iconName.includes('End');
  const idx = mockRoleIdx[iconName] ?? 0;
  const roles = isEndfield
    ? [
        { uid: 'EF-10029384', nickname: '管理员·塔卫二' },
        { uid: 'EF-20884120', nickname: '终末地小号' },
      ]
    : [{ uid: 'AK-41902311', nickname: 'Dr.Talos' }];
  const active = roles[idx % roles.length];
  return {
    iconName,
    supportsGameData: true,
    visible: mockShowGameData,
    expanded: mockGameDataExpanded,
    weeklyPlaytime: isEndfield ? '6.8 小时' : '4.2 小时',
    totalPlaytime: isEndfield ? '128.4 小时' : '542.0 小时',
    playtimeSummary: isEndfield ? '本周 6.8 小时 · 总计 128.4 小时' : '本周 4.2 小时 · 总计 542.0 小时',
    hasData: true,
    loading: false,
    playerName: active.nickname,
    playerLevel: isEndfield ? 'Lv.58' : 'Lv.120',
    selectedUid: active.uid,
    selectedIndex: idx % roles.length,
    roleCount: roles.length,
    roles,
    metrics: isEndfield
      ? [
          { iconName: 'sanity', iconUrl: '', label: '实时理智', current: '176', total: '200', ratioPercent: 88, rawText: '176 / 200' },
          { iconName: 'endfield-daily', iconUrl: '', label: '每日活跃', current: '80', total: '100', ratioPercent: 80, rawText: '80 / 100' },
          { iconName: 'endfield-weekly', iconUrl: '', label: '每周事务', current: '4', total: '5', ratioPercent: 80, rawText: '4 / 5' },
          { iconName: 'endfield-protocol', iconUrl: '', label: '协议通行证', current: '46', total: '60', ratioPercent: 76.7, rawText: '46 / 60' },
          { iconName: 'endfield-authority', iconUrl: '', label: '权限等级', current: '8', total: '10', ratioPercent: 80, rawText: '8 / 10' },
        ]
      : [
          { iconName: 'sanity', iconUrl: '', label: '实时理智', current: '122', total: '135', ratioPercent: 90.4, rawText: '122 / 135' },
          { iconName: 'recruit', iconUrl: '', label: '公开招募', current: '4', total: '4', ratioPercent: 100, rawText: '4 / 4' },
          { iconName: 'daily', iconUrl: '', label: '每日任务', current: '100', total: '100', ratioPercent: 100, rawText: '100 / 100' },
          { iconName: 'weekly', iconUrl: '', label: '每周任务', current: '850', total: '1000', ratioPercent: 85, rawText: '850 / 1000' },
          { iconName: 'annihilation', iconUrl: '', label: '剿灭作战', current: '1800', total: '1800', ratioPercent: 100, rawText: '1800 / 1800' },
          { iconName: 'security', iconUrl: '', label: '保全派驻', current: '2', total: '2', ratioPercent: 100, rawText: '2 / 2' },
        ],
    statusMessage: '已从森空岛同步实时数据',
    emptyMessage: '',
    disclaimer: '游戏数据来源于森空岛接口，可能存在一定延迟，仅供参考。',
    needsSkylandLogin: mockSkyland.tokenCount === 0,
  };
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
        showGameData: mockShowGameData,
        gameDataExpanded: mockGameDataExpanded,
        useHardLink: false,
        accentMode: 'game',
        enableVideoBackground: true,
        requireAdminOnStartup: true,
        payloadOnboardingDismissed: mockPayloadOnboardingDismissed,
        customVideoBgPaths: {},
        selectedIconName: 'Endfield',
        isElevated: false,
        appVersion: '0.2.3',
        configDir: 'C:\\Users\\Preview\\AppData\\Local\\TalosLauncher',
        payloadDir: 'D:\\TalosLauncher\\load',
        logsDir: 'D:\\TalosLauncher\\logs',
      },
      migration: {
        configExists: !isFreshPreview,
        configPath: 'C:\\Users\\Preview\\AppData\\Local\\XelLauncher\\config.json',
        configuredGamesCount: isFreshPreview ? 0 : 8,
        configuredInstalledGamesCount: isFreshPreview ? 0 : 2,
        accountBackupCount: isFreshPreview ? 0 : 3,
        hasPlaytime: !isFreshPreview,
        hasCovers: !isFreshPreview,
        detectedLoadPath: isFreshPreview ? '' : 'D:\\Software\\GameTools\\XelLauncher\\load',
        detectedLoadChannels: isFreshPreview
          ? []
          : ['ArkOfficial', 'ArkBilibili', 'EndOfficial', 'EndBilibili', 'EndGlobal', 'EndPlay', 'EndSteam'],
        hasEndSteam: !isFreshPreview,
        alreadyImportedAtUtc: '',
        shouldPromptImport: false,
      },
      payloads: [...mockPayloads],
      shouldPromptPayloadOnboarding:
        !mockPayloadOnboardingDismissed &&
        mockPayloads.some((p) => p.supportsOnlineUpdate) &&
        mockPayloads.every((p) => !p.directoryExists),
      channels: getMockChannels(),
      games: [...mockGames],
    };
    return boot;
  }

  if (method === 'games.list') return [...mockGames];
  if (method === 'games.listChannels') return getMockChannels();
  if (method === 'games.add') {
    const iconName = (params?.iconName as string) || '';
    const ch = MOCK_CHANNEL_CATALOG.find((c) => c.iconName === iconName);
    if (!ch) throw new Error(`未知渠道: ${iconName}`);
    if (!mockGames.some((g) => g.iconName === iconName)) {
      const targetIdx = MOCK_CHANNEL_CATALOG.findIndex((c) => c.iconName === iconName);
      const insertAt = mockGames.findIndex(
        (g) => MOCK_CHANNEL_CATALOG.findIndex((c) => c.iconName === g.iconName) > targetIdx,
      );
      const item = createMockGameItem(ch);
      if (insertAt === -1) mockGames = [...mockGames, item];
      else mockGames = [...mockGames.slice(0, insertAt), item, ...mockGames.slice(insertAt)];
    }
    return mockGames.find((g) => g.iconName === iconName)!;
  }
  if (method === 'games.remove') {
    const iconName = (params?.iconName as string) || '';
    mockGames = mockGames.filter((g) => g.iconName !== iconName);
    return [...mockGames];
  }
  if (method === 'games.reorder') {
    const order = (params?.iconNames as string[]) ?? [];
    const rank = new Map(order.map((id, i) => [id, i]));
    mockGames = [...mockGames].sort(
      (a, b) => (rank.get(a.iconName) ?? 999) - (rank.get(b.iconName) ?? 999),
    );
    return [...mockGames];
  }

  if (method === 'tools.getState') {
    return getMockToolCatalogState((params?.iconName as string) || 'Endfield');
  }
  if (method === 'tools.probeWebsite') {
    const raw = String(params?.url ?? '').trim();
    const withScheme = raw.includes('://') ? raw : `https://${raw}`;
    let parsed: URL;
    try {
      parsed = new URL(withScheme);
    } catch {
      throw new Error('网站地址格式无效，请确认使用 http:// 或 https:// 协议。');
    }
    const host = parsed.hostname.replace(/^www\./i, '');
    const probe: WebsiteIconProbeDto = {
      normalizedUrl: parsed.href,
      suggestedName: host.split('.')[0]?.toUpperCase() || host,
      iconUrl: buildMockSvgIconDataUrl(host, '#38BDF8'),
      iconPath: '',
      source: 'html-link',
    };
    return probe;
  }
  if (method === 'tools.importIcon') {
    return {
      iconPath: String(params?.filePath ?? ''),
      iconUrl: buildMockSvgIconDataUrl('L', '#FACC15'),
    };
  }
  if (method === 'tools.addBuiltIn') {
    const iconName = String(params?.iconName ?? 'Endfield');
    const toolId = String(params?.toolId ?? '');
    const insertIndex = typeof params?.insertIndex === 'number' ? params.insertIndex : undefined;
    const currentIds = getMockToolCatalogState(iconName)
      .activeTools.map((t) => t.id)
      .filter((id) => id !== toolId);
    mockHiddenToolIds[iconName] = (mockHiddenToolIds[iconName] ?? []).filter((id) => id !== toolId);
    const slot = insertIndex !== undefined ? Math.max(0, Math.min(currentIds.length, insertIndex)) : currentIds.length;
    currentIds.splice(slot, 0, toolId);
    mockToolOrders[iconName] = currentIds;
    syncMockGameTools();
    return { state: getMockToolCatalogState(iconName), games: [...mockGames] };
  }
  if (method === 'tools.addCustom') {
    const iconName = String(params?.iconName ?? 'Endfield');
    const name = String(params?.name ?? '').trim();
    const url = String(params?.url ?? '').trim();
    const normalizedUrl = url.includes('://') ? url : `https://${url}`;
    const insertIndex = typeof params?.insertIndex === 'number' ? params.insertIndex : undefined;
    if (!name) throw new Error('请输入工具名称。');
    const newId = `custom_${Date.now().toString(36)}`;
    const iconUrl = buildMockSvgIconDataUrl(name, '#34D399');
    const existing = mockCustomTools[iconName] ?? [];
    mockCustomTools[iconName] = [...existing, { id: newId, name, url: normalizedUrl, iconUrl, builtIn: false, isEnabled: true }];
    const currentIds = getMockToolCatalogState(iconName)
      .activeTools.map((t) => t.id)
      .filter((id) => id !== newId);
    const slot = insertIndex !== undefined ? Math.max(0, Math.min(currentIds.length, insertIndex)) : currentIds.length;
    currentIds.splice(slot, 0, newId);
    mockToolOrders[iconName] = currentIds;
    syncMockGameTools();
    return { state: getMockToolCatalogState(iconName), games: [...mockGames] };
  }
  if (method === 'tools.remove') {
    const iconName = String(params?.iconName ?? 'Endfield');
    const toolId = String(params?.toolId ?? '');
    const isBuiltIn = getMockBuiltInTools(iconName).some((t) => t.id === toolId);
    if (isBuiltIn) {
      mockHiddenToolIds[iconName] = Array.from(new Set([...(mockHiddenToolIds[iconName] ?? []), toolId]));
    } else {
      mockCustomTools[iconName] = (mockCustomTools[iconName] ?? []).filter((t) => t.id !== toolId);
    }
    mockToolOrders[iconName] = (mockToolOrders[iconName] ?? []).filter((id) => id !== toolId);
    syncMockGameTools();
    return { state: getMockToolCatalogState(iconName), games: [...mockGames] };
  }
  if (method === 'tools.reorder') {
    const iconName = String(params?.iconName ?? 'Endfield');
    const toolIds = Array.isArray(params?.toolIds) ? (params.toolIds as string[]) : [];
    const activeIds = getMockToolCatalogState(iconName).activeTools.map((t) => t.id);
    const filtered = toolIds.filter((id) => activeIds.includes(id));
    for (const id of activeIds) {
      if (!filtered.includes(id)) filtered.push(id);
    }
    mockToolOrders[iconName] = filtered;
    syncMockGameTools();
    return { state: getMockToolCatalogState(iconName), games: [...mockGames] };
  }
  if (method === 'tools.refreshCustomIcon') {
    const iconName = String(params?.iconName ?? 'Endfield');
    const toolId = String(params?.toolId ?? '');
    mockCustomTools[iconName] = (mockCustomTools[iconName] ?? []).map((t) =>
      t.id === toolId ? { ...t, iconUrl: buildMockSvgIconDataUrl(t.name, '#60A5FA') } : t,
    );
    syncMockGameTools();
    return { state: getMockToolCatalogState(iconName), games: [...mockGames] };
  }
  if (method === 'tools.reset') {
    const iconName = String(params?.iconName ?? 'Endfield');
    delete mockHiddenToolIds[iconName];
    delete mockToolOrders[iconName];
    syncMockGameTools();
    return { state: getMockToolCatalogState(iconName), games: [...mockGames] };
  }
  if (method === 'dialog.pickImageFile') {
    return '';
  }

  if (method === 'games.getStatus' || method === 'games.refreshStatus') {
    const iconName = (params?.iconName as string) || 'Endfield';
    const isEndfield = iconName.includes('End');
    const isRunning = mockRunningGames.has(iconName);
    const st: GameStatusDto = {
      iconName,
      state: isRunning ? 'running' : 'ready',
      isInstalled: true,
      hasUpdate: false,
      hasPreload: false,
      preloadCompleted: false,
      isRunning,
      canStop: isRunning,
      canPause: false,
      localVersion: isEndfield ? '1.7.2' : '2.5.60',
      remoteVersion: isEndfield ? '1.7.2' : '2.5.60',
      preloadVersion: '',
      installPath: isEndfield ? 'D:\\Hypergryph Launcher\\games\\Arknights Endfield' : 'D:\\Games\\Arknights',
      sharedRootMode: 'Shared',
      detectedBaseChannel: 'Official',
      isSharedRoot: true,
      sharedChannels: ['Official', 'Global', 'Bilibili'],
      playtimeText: isEndfield ? '128.4 小时' : '542.0 小时',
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
    const isEndfield = iconName.includes('End');
    const m: GameMediaDto = {
      iconName,
      coverUrl: isEndfield ? PREVIEW_ENDFIELD_COVER : PREVIEW_ARKNIGHTS_COVER,
      customVideoUrl: '',
      isVideoEnabled: false,
      banners: [
        {
          imageUrl: isEndfield ? PREVIEW_ENDFIELD_COVER : PREVIEW_ARKNIGHTS_COVER,
          jumpUrl: 'https://endfield.hypergryph.com',
        },
        {
          imageUrl: PREVIEW_BANNER_2,
          jumpUrl: 'https://endfield.hypergryph.com',
        },
        {
          imageUrl: PREVIEW_BANNER_3,
          jumpUrl: 'https://www.skland.com',
        },
      ],
      notices: [
        { category: '活动', title: '「谷地测试」版本前瞻特别通讯回放现已上线', date: '12/03', jumpUrl: 'https://endfield.hypergryph.com' },
        { category: '公告', title: '1.7.2 版本客户端资源更新及多服兼容优化说明', date: '11/28', jumpUrl: 'https://endfield.hypergryph.com' },
        { category: '资讯', title: '森空岛每日签到联动与角色数据面板现已接入', date: '11/24', jumpUrl: 'https://www.skland.com' },
      ],
    };
    return m;
  }

  if (method === 'accounts.getState' || method === 'accounts.setDefault' || method === 'accounts.switch') {
    const iconName = (params?.iconName as string) || 'Endfield';
    if (method !== 'accounts.getState' && typeof params?.accountId === 'string') {
      mockDefaultAccountIds[iconName] = params.accountId;
    }
    const defaultAccountId = mockDefaultAccountIds[iconName] ?? 'A1';
    return {
      iconName,
      supported: true,
      enabled: true,
      sdkIdentified: true,
      defaultAccountId,
      accounts: [
        { id: 'A1', remark: '官服主号 · 管理员', isDefault: defaultAccountId === 'A1', isEnabled: true, hasSnapshot: true },
        { id: 'A2', remark: '测试备用号', isDefault: defaultAccountId === 'A2', isEnabled: true, hasSnapshot: true },
      ],
    };
  }

  if (method === 'settings.update') {
    if (typeof params?.showGameData === 'boolean') mockShowGameData = params.showGameData;
    if (typeof params?.gameDataExpanded === 'boolean') mockGameDataExpanded = params.gameDataExpanded;
    if (typeof params?.payloadOnboardingDismissed === 'boolean') {
      mockPayloadOnboardingDismissed = params.payloadOnboardingDismissed;
    }
    const base = (mockRpc('app.getBootState') as BootStateDto).settings;
    return {
      ...base,
      ...params,
      showGameData: mockShowGameData,
      gameDataExpanded: mockGameDataExpanded,
      payloadOnboardingDismissed: mockPayloadOnboardingDismissed,
    };
  }

  if (method === 'dashboard.get' || method === 'dashboard.refresh') {
    return buildMockDashboard((params?.iconName as string) || 'Endfield');
  }
  if (method === 'dashboard.switchRole') {
    const iconName = (params?.iconName as string) || 'Endfield';
    const dir = (params?.direction as number) ?? 1;
    mockRoleIdx[iconName] = ((mockRoleIdx[iconName] ?? 0) + (dir >= 0 ? 1 : -1) + 2) % 2;
    return buildMockDashboard(iconName);
  }
  if (method === 'dashboard.setExpanded') {
    mockGameDataExpanded = Boolean(params?.expanded);
    return buildMockDashboard((params?.iconName as string) || 'Endfield');
  }
  if (method === 'dashboard.setVisible') {
    mockShowGameData = Boolean(params?.visible);
    return buildMockDashboard((params?.iconName as string) || 'Endfield');
  }

  if (method === 'sign.getSkyland') return mockSkyland;
  if (method === 'sign.getSkport') return mockSkport;
  if (method === 'sign.skylandCreateQr') {
    return { scanId: 'preview-scan-id', scanUrl: 'https://www.skland.com/qr-login-preview' };
  }
  if (method === 'sign.skylandPollQr') {
    return { status: 100, message: '请使用森空岛 App 扫码确认（预览模式）', completed: false, expired: false, state: mockSkyland };
  }
  if (method === 'sign.skylandUpdateSettings') {
    mockSkyland = { ...mockSkyland, ...params };
    return mockSkyland;
  }
  if (method === 'sign.skportUpdateSettings') {
    mockSkport = { ...mockSkport, ...params };
    return mockSkport;
  }
  if (method === 'sign.skylandSignNow') {
    mockSkyland = { ...mockSkyland, logs: [...mockSkyland.logs, `[${new Date().toLocaleTimeString()}] [森空岛] 预览模式模拟签到成功。`] };
    return { success: true, succeeded: 1, failed: 0, messages: ['成功 1'], state: mockSkyland };
  }
  if (method === 'sign.skportSignNow') {
    mockSkport = { ...mockSkport, logs: [...mockSkport.logs, `[${new Date().toLocaleTimeString()}] [SKPORT] 预览模式暂无 Token。`] };
    return { success: false, succeeded: 0, failed: 0, messages: [], state: mockSkport };
  }
  if (method === 'sign.skylandAddTokens') {
    mockSkyland = { ...mockSkyland, tokenCount: mockSkyland.tokenCount + 1, maskedTokens: [...mockSkyland.maskedTokens, 'sk_demo••••••1234'] };
    return mockSkyland;
  }
  if (method === 'sign.skportAddTokens') {
    mockSkport = { ...mockSkport, tokenCount: mockSkport.tokenCount + 1, maskedTokens: [...mockSkport.maskedTokens, 'sp_demo••••••9876'] };
    return mockSkport;
  }
  if (method === 'sign.skylandClearLogs') {
    mockSkyland = { ...mockSkyland, logs: [] };
    return mockSkyland;
  }
  if (method === 'sign.skportClearLogs') {
    mockSkport = { ...mockSkport, logs: [] };
    return mockSkport;
  }

  if (method === 'games.launch') {
    const iconName = (params?.iconName as string) || '';
    const game = mockGames.find((g) => g.iconName === iconName);
    const sharedPeers = game
      ? mockGames.filter(
          (g) =>
            g.gameId === game.gameId &&
            g.rootPath.toLowerCase() === game.rootPath.toLowerCase(),
        )
      : [];
    const payload = mockPayloads.find((p) => p.iconName === iconName);
    if (
      game &&
      sharedPeers.length >= 2 &&
      game.channel !== 'Official' &&
      payload &&
      !payload.directoryExists
    ) {
      throw new RpcError(
        `当前共用目录底层为 官服，切换到 ${game.displayName} 需要先拉取切服资源（load\\${payload.payloadDirectoryName}）。`,
        'MISSING_SERVER_PAYLOAD',
        {
          iconName: game.iconName,
          targetLabel: game.displayName,
          baseChannelLabel: '官服',
          payloadDirectoryName: payload.payloadDirectoryName,
          supportsOnlineUpdate: payload.supportsOnlineUpdate,
        },
      );
    }
    if (game) mockRunningGames.add(iconName);
    return true;
  }
  if (method === 'games.stop') {
    return mockRunningGames.delete(String(params?.iconName ?? ''));
  }

  if (method === 'payloads.list') return [...mockPayloads];
  if (method === 'payloads.setAutoUpdate') {
    const iconName = (params?.iconName as string) || '';
    const enabled = Boolean(params?.enabled);
    mockPayloads = mockPayloads.map((p) =>
      p.iconName === iconName ? { ...p, autoUpdateEnabled: enabled } : p,
    );
    return [...mockPayloads];
  }
  if (method === 'payloads.update') {
    const reqNames = Array.isArray(params?.iconNames)
      ? (params?.iconNames as string[])
      : [];
    const targetSet = new Set(
      reqNames.length > 0
        ? reqNames
        : mockPayloads.filter((p) => p.supportsOnlineUpdate).map((p) => p.iconName),
    );
    mockPayloads = mockPayloads.map((p) => {
      if (!p.supportsOnlineUpdate || !targetSet.has(p.iconName)) return p;
      const estimatedBytes = p.iconName.startsWith('Bili') ? 196_000_000 : 15_000_000;
      return {
        ...p,
        version: p.family === 'Endfield' ? '1.7.2' : '2.5.60',
        fileCount: 16,
        totalBytes: estimatedBytes,
        updatedAtUtc: '2026-12-04T08:00:00Z',
        directoryExists: true,
        isCurrentVersion: true,
      };
    });
    return [...mockPayloads];
  }
  if (method === 'payloads.importFromDir') {
    mockPayloads = mockPayloads.map((p) => ({
      ...p,
      version: p.supportsOnlineUpdate ? (p.family === 'Endfield' ? '1.7.2' : '2.5.60') : '本地',
      fileCount: 12,
      totalBytes: p.totalBytes || 12_000_000,
      directoryExists: true,
      isCurrentVersion: true,
    }));
    return { importedCount: mockPayloads.length, profiles: [...mockPayloads] };
  }
  if (method === 'logs.get') return '[Preview Mode] TalosLauncher UI ready.';
  return {};
}

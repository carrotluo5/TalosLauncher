import type {
  GameChannelDto,
  GameDashboardDto,
  GameItemDto,
  ServerPayloadInfoDto,
  SignProviderStateDto,
  ToolCatalogStateDto,
  ToolLinkDto,
} from '../types';
import { MOCK_CHANNEL_CATALOG, getMockBuiltInTools } from './previewAssets';

export const isFreshPreview =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('previewScenario') === 'fresh';

export const mockState = {
  showGameData: true,
  videoEnabled: true,
  lowResourceMode: false,
  protectBiliAccountCache: true,
  updateMirror: 'auto',
  gameDataExpanded: false,
  payloadOnboardingDismissed: !isFreshPreview,
  runningGames: new Set<string>(),
  roleIdx: { Endfield: 0, Arknights: 0 } as Record<string, number>,
  hiddenToolIds: {} as Record<string, string[]>,
  customTools: {} as Record<string, ToolLinkDto[]>,
  toolOrders: {} as Record<string, string[]>,
  defaultAccountIds: {} as Record<string, string>,
  payloads: [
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
  ] as ServerPayloadInfoDto[],
  games: [] as GameItemDto[],
  skyland: {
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
  } as SignProviderStateDto,
  skport: {
    provider: 'skport',
    tokenCount: 0,
    maskedTokens: [],
    signEnabled: false,
    startupSignEnabled: false,
    lastAutoSignDate: '',
    logs: ['[2026-12-04 00:05:00] [SKPORT] 当前未配置 Token，可在下方登录或导入。'],
  } as SignProviderStateDto,
};

export function getMockToolCatalogState(iconName: string): ToolCatalogStateDto {
  const presets = getMockBuiltInTools(iconName);
  const hidden = new Set(mockState.hiddenToolIds[iconName] ?? []);
  const customTools = (mockState.customTools[iconName] ?? []).map((t) => ({ ...t }));
  const builtInTools = presets.map((t) => ({ ...t, isEnabled: !hidden.has(t.id) }));

  const canonicalActive = [
    ...builtInTools.filter((t) => t.isEnabled).map((t) => ({ ...t })),
    ...customTools.map((t) => ({ ...t, isEnabled: true })),
  ];
  const order = mockState.toolOrders[iconName] ?? [];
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

export function createMockGameItem(ch: Omit<GameChannelDto, 'isConfigured'>): GameItemDto {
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
    playtimeText: isEndfield ? '周时长：6.8 小时  总时长：128.4 小时' : '周时长：4.2 小时  总时长：542.0 小时',
    tools: getMockToolCatalogState(ch.iconName).activeTools,
  };
}

mockState.games = [
  createMockGameItem(MOCK_CHANNEL_CATALOG[0]),
  createMockGameItem(MOCK_CHANNEL_CATALOG[1]),
  createMockGameItem(MOCK_CHANNEL_CATALOG[3]),
];

export function syncMockGameTools(): void {
  mockState.games = mockState.games.map((g) => ({
    ...g,
    tools: getMockToolCatalogState(g.iconName).activeTools,
  }));
}

export function getMockChannels(): GameChannelDto[] {
  return MOCK_CHANNEL_CATALOG.map((ch) => ({
    ...ch,
    isConfigured: mockState.games.some((g) => g.iconName === ch.iconName),
  }));
}

export function buildMockDashboard(iconName: string): GameDashboardDto {
  const isEndfield = iconName.includes('End');
  const idx = mockState.roleIdx[iconName] ?? 0;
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
    visible: mockState.showGameData,
    expanded: mockState.gameDataExpanded,
    weeklyPlaytime: isEndfield ? '6.8 小时' : '4.2 小时',
    totalPlaytime: isEndfield ? '128.4 小时' : '542.0 小时',
    playtimeSummary: isEndfield ? '周时长：6.8 小时  总时长：128.4 小时' : '周时长：4.2 小时  总时长：542.0 小时',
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
    statusMessage: '森空岛同步于 12:30',
    emptyMessage: '',
    disclaimer: '游戏数据来源于森空岛接口，可能存在一定延迟，仅供参考。',
    needsSkylandLogin: mockState.skyland.tokenCount === 0,
  };
}

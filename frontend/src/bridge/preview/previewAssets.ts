import type { GameChannelDto, ToolLinkDto } from '../types';

export const PREVIEW_ENDFIELD_COVER =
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

export const PREVIEW_ARKNIGHTS_COVER =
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

export const PREVIEW_BANNER_2 =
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

export const PREVIEW_BANNER_3 =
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

export const PREVIEW_UPDATE_MIRRORS = [
  { id: 'auto', name: '自动优选（推荐）', description: '默认优先使用内置加速镜像，失败时自动切换并以 GitHub 直连兜底' },
  { id: 'edgeone', name: 'gh-proxy (EdgeOne)', description: '默认首选，支持更新检查与下载加速' },
  { id: 'wget-la', name: 'wget.la', description: '独立节点，支持更新检查与下载加速' },
  { id: 'hk', name: 'gh-proxy (香港)', description: '香港节点，支持更新检查与下载加速' },
  { id: 'gh-proxy', name: 'gh-proxy (主站)', description: '主站节点，支持更新检查与下载加速' },
  { id: 'ghproxy-net', name: 'ghproxy.net', description: '备用下载镜像（检查更新仍走支持 API 的源或直连）' },
  { id: 'ghproxy-vip', name: 'ghproxy.vip', description: '备用下载镜像（检查更新仍走支持 API 的源或直连）' },
  { id: 'direct', name: '仅 GitHub 直连', description: '跳过加速镜像，直接连接 GitHub 官方源' },
];

export const MOCK_CHANNEL_CATALOG: Omit<GameChannelDto, 'isConfigured'>[] = [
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

export function getMockBuiltInTools(iconName: string): ToolLinkDto[] {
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

export function buildMockSvgIconDataUrl(label: string, color = '#22D3EE'): string {
  const ch = (label || 'T').trim().slice(0, 1).toUpperCase();
  return (
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${color}"/><text x="32" y="42" text-anchor="middle" font-family="sans-serif" font-size="30" font-weight="800" fill="#0B0F17">${ch}</text></svg>`,
    )
  );
}

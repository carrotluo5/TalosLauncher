import type {
  BootStateDto,
  GameMediaDto,
  GameStatusDto,
  WebsiteIconProbeDto,
} from './types';
import { RpcError } from './client';
import { emptyPlaytimeStats, previewPlaytimeStats } from '../utils/playtime';
import {
  MOCK_CHANNEL_CATALOG,
  PREVIEW_ARKNIGHTS_COVER,
  PREVIEW_BANNER_2,
  PREVIEW_BANNER_3,
  PREVIEW_ENDFIELD_COVER,
  PREVIEW_UPDATE_MIRRORS,
  buildMockSvgIconDataUrl,
  getMockBuiltInTools,
} from './preview/previewAssets';
import {
  buildMockDashboard,
  createMockGameItem,
  getMockChannels,
  getMockToolCatalogState,
  isFreshPreview,
  mockState,
  syncMockGameTools,
} from './preview/previewState';

// Browser preview fallback when inspecting UI outside WebView2.
export function mockRpc(method: string, params?: Record<string, unknown>): unknown {
  if (method === 'app.getBootState' || method === 'migration.detect') {
    const boot: BootStateDto = {
      selectedIconName: 'Endfield',
      windowState: { isMaximized: false, isElevated: false },
      settings: {
        language: 'zh-CN',
        closeAfterLaunch: false,
        hideToTrayOnLaunch: false,
        lowResourceMode: mockState.lowResourceMode,
        showTrayIcon: false,
        minimizeToTray: false,
        checkGameUpdates: true,
        archiveLauncherImages: false,
        protectBiliAccountCache: mockState.protectBiliAccountCache,
        hideToolSidebar: false,
        showGameData: mockState.showGameData,
        gameDataExpanded: mockState.gameDataExpanded,
        useHardLink: false,
        accentMode: 'game',
        updateMirror: mockState.updateMirror,
        updateMirrors: PREVIEW_UPDATE_MIRRORS,
        enableVideoBackground: mockState.videoEnabled,
        requireAdminOnStartup: true,
        payloadOnboardingDismissed: mockState.payloadOnboardingDismissed,
        customVideoBgPaths: {},
        selectedIconName: 'Endfield',
        isElevated: false,
        appVersion: typeof __TALOS_VERSION__ === 'string' ? __TALOS_VERSION__ : '',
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
      payloads: [...mockState.payloads],
      shouldPromptPayloadOnboarding:
        !mockState.payloadOnboardingDismissed &&
        mockState.payloads.some((p) => p.supportsOnlineUpdate) &&
        mockState.payloads.every((p) => !p.directoryExists),
      channels: getMockChannels(),
      games: [...mockState.games],
    };
    return method === 'migration.detect' ? boot.migration : boot;
  }

  if (method === 'games.list') return [...mockState.games];
  if (method === 'games.listChannels') return getMockChannels();
  if (method === 'games.add') {
    const iconName = (params?.iconName as string) || '';
    const ch = MOCK_CHANNEL_CATALOG.find((c) => c.iconName === iconName);
    if (!ch) throw new Error(`未知渠道: ${iconName}`);
    if (!mockState.games.some((g) => g.iconName === iconName)) {
      const targetIdx = MOCK_CHANNEL_CATALOG.findIndex((c) => c.iconName === iconName);
      const insertAt = mockState.games.findIndex(
        (g) => MOCK_CHANNEL_CATALOG.findIndex((c) => c.iconName === g.iconName) > targetIdx,
      );
      const item = createMockGameItem(ch);
      if (insertAt === -1) mockState.games = [...mockState.games, item];
      else mockState.games = [...mockState.games.slice(0, insertAt), item, ...mockState.games.slice(insertAt)];
    }
    return mockState.games.find((g) => g.iconName === iconName)!;
  }
  if (method === 'games.remove') {
    const iconName = (params?.iconName as string) || '';
    mockState.games = mockState.games.filter((g) => g.iconName !== iconName);
    return [...mockState.games];
  }
  if (method === 'games.reorder') {
    const order = (params?.iconNames as string[]) ?? [];
    const rank = new Map(order.map((id, i) => [id, i]));
    mockState.games = [...mockState.games].sort(
      (a, b) => (rank.get(a.iconName) ?? 999) - (rank.get(b.iconName) ?? 999),
    );
    return [...mockState.games];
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
    mockState.hiddenToolIds[iconName] = (mockState.hiddenToolIds[iconName] ?? []).filter((id) => id !== toolId);
    const slot = insertIndex !== undefined ? Math.max(0, Math.min(currentIds.length, insertIndex)) : currentIds.length;
    currentIds.splice(slot, 0, toolId);
    mockState.toolOrders[iconName] = currentIds;
    syncMockGameTools();
    return { state: getMockToolCatalogState(iconName), games: [...mockState.games] };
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
    const existing = mockState.customTools[iconName] ?? [];
    mockState.customTools[iconName] = [...existing, { id: newId, name, url: normalizedUrl, iconUrl, builtIn: false, isEnabled: true }];
    const currentIds = getMockToolCatalogState(iconName)
      .activeTools.map((t) => t.id)
      .filter((id) => id !== newId);
    const slot = insertIndex !== undefined ? Math.max(0, Math.min(currentIds.length, insertIndex)) : currentIds.length;
    currentIds.splice(slot, 0, newId);
    mockState.toolOrders[iconName] = currentIds;
    syncMockGameTools();
    return { state: getMockToolCatalogState(iconName), games: [...mockState.games] };
  }
  if (method === 'tools.remove') {
    const iconName = String(params?.iconName ?? 'Endfield');
    const toolId = String(params?.toolId ?? '');
    const isBuiltIn = getMockBuiltInTools(iconName).some((t) => t.id === toolId);
    if (isBuiltIn) {
      mockState.hiddenToolIds[iconName] = Array.from(new Set([...(mockState.hiddenToolIds[iconName] ?? []), toolId]));
    } else {
      mockState.customTools[iconName] = (mockState.customTools[iconName] ?? []).filter((t) => t.id !== toolId);
    }
    mockState.toolOrders[iconName] = (mockState.toolOrders[iconName] ?? []).filter((id) => id !== toolId);
    syncMockGameTools();
    return { state: getMockToolCatalogState(iconName), games: [...mockState.games] };
  }
  if (method === 'tools.reorder') {
    const iconName = String(params?.iconName ?? 'Endfield');
    const toolIds = Array.isArray(params?.toolIds) ? (params.toolIds as string[]) : [];
    const activeIds = getMockToolCatalogState(iconName).activeTools.map((t) => t.id);
    const filtered = toolIds.filter((id) => activeIds.includes(id));
    for (const id of activeIds) {
      if (!filtered.includes(id)) filtered.push(id);
    }
    mockState.toolOrders[iconName] = filtered;
    syncMockGameTools();
    return { state: getMockToolCatalogState(iconName), games: [...mockState.games] };
  }
  if (method === 'tools.refreshCustomIcon') {
    const iconName = String(params?.iconName ?? 'Endfield');
    const toolId = String(params?.toolId ?? '');
    mockState.customTools[iconName] = (mockState.customTools[iconName] ?? []).map((t) =>
      t.id === toolId ? { ...t, iconUrl: buildMockSvgIconDataUrl(t.name, '#60A5FA') } : t,
    );
    syncMockGameTools();
    return { state: getMockToolCatalogState(iconName), games: [...mockState.games] };
  }
  if (method === 'tools.reset') {
    const iconName = String(params?.iconName ?? 'Endfield');
    delete mockState.hiddenToolIds[iconName];
    delete mockState.toolOrders[iconName];
    syncMockGameTools();
    return { state: getMockToolCatalogState(iconName), games: [...mockState.games] };
  }
  if (method === 'dialog.pickImageFile') {
    return '';
  }

  if (method === 'games.getStatus' || method === 'games.refreshStatus') {
    const iconName = (params?.iconName as string) || 'Endfield';
    const isEndfield = iconName.includes('End');
    const isRunning = mockState.runningGames.has(iconName);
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
      playtimeText: buildMockDashboard(iconName).playtimeSummary,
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
      mockState.defaultAccountIds[iconName] = params.accountId;
    }
    const defaultAccountId = mockState.defaultAccountIds[iconName] ?? 'A1';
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

  if (method === 'settings.get') return (mockRpc('app.getBootState') as BootStateDto).settings;
  if (method === 'settings.update') {
    if (typeof params?.lowResourceMode === 'boolean') mockState.lowResourceMode = params.lowResourceMode;
    if (typeof params?.enableVideoBackground === 'boolean') mockState.videoEnabled = params.enableVideoBackground;
    if (typeof params?.showGameData === 'boolean') mockState.showGameData = params.showGameData;
    if (typeof params?.gameDataExpanded === 'boolean') mockState.gameDataExpanded = params.gameDataExpanded;
    if (typeof params?.payloadOnboardingDismissed === 'boolean') {
      mockState.payloadOnboardingDismissed = params.payloadOnboardingDismissed;
    }
    if (typeof params?.protectBiliAccountCache === 'boolean') {
      mockState.protectBiliAccountCache = params.protectBiliAccountCache;
    }
    if (typeof params?.updateMirror === 'string') {
      mockState.updateMirror = PREVIEW_UPDATE_MIRRORS.some((m) => m.id === params.updateMirror)
        ? params.updateMirror
        : 'auto';
    }
    const base = (mockRpc('app.getBootState') as BootStateDto).settings;
    return {
      ...base,
      ...params,
      updateMirror: mockState.updateMirror,
      updateMirrors: PREVIEW_UPDATE_MIRRORS,
      protectBiliAccountCache: mockState.protectBiliAccountCache,
      showGameData: mockState.showGameData,
      gameDataExpanded: mockState.gameDataExpanded,
      payloadOnboardingDismissed: mockState.payloadOnboardingDismissed,
    };
  }

  if (method === 'dashboard.get' || method === 'dashboard.refresh') {
    return buildMockDashboard((params?.iconName as string) || 'Endfield');
  }
  if (method === 'dashboard.switchRole') {
    const iconName = (params?.iconName as string) || 'Endfield';
    const dir = (params?.direction as number) ?? 1;
    mockState.roleIdx[iconName] = ((mockState.roleIdx[iconName] ?? 0) + (dir >= 0 ? 1 : -1) + 2) % 2;
    return buildMockDashboard(iconName);
  }
  if (method === 'dashboard.setExpanded') {
    mockState.gameDataExpanded = Boolean(params?.expanded);
    return buildMockDashboard((params?.iconName as string) || 'Endfield');
  }
  if (method === 'dashboard.setVisible') {
    mockState.showGameData = Boolean(params?.visible);
    return buildMockDashboard((params?.iconName as string) || 'Endfield');
  }

  if (method === 'sign.getSkyland') return mockState.skyland;
  if (method === 'sign.getSkport') return mockState.skport;
  if (method === 'sign.skylandCreateQr') {
    return { scanId: 'preview-scan-id', scanUrl: 'https://www.skland.com/qr-login-preview' };
  }
  if (method === 'sign.skylandPollQr') {
    return { status: 100, message: '请使用森空岛 App 扫码确认（预览模式）', completed: false, expired: false, state: mockState.skyland };
  }
  if (method === 'sign.skylandUpdateSettings') {
    mockState.skyland = { ...mockState.skyland, ...params };
    return mockState.skyland;
  }
  if (method === 'sign.skportUpdateSettings') {
    mockState.skport = { ...mockState.skport, ...params };
    return mockState.skport;
  }
  if (method === 'sign.skylandSignNow') {
    mockState.skyland = { ...mockState.skyland, logs: [...mockState.skyland.logs, `[${new Date().toLocaleTimeString()}] [森空岛] 预览模式模拟签到成功。`] };
    return { success: true, succeeded: 1, failed: 0, messages: ['成功 1'], state: mockState.skyland };
  }
  if (method === 'sign.skportSignNow') {
    mockState.skport = { ...mockState.skport, logs: [...mockState.skport.logs, `[${new Date().toLocaleTimeString()}] [SKPORT] 预览模式暂无 Token。`] };
    return { success: false, succeeded: 0, failed: 0, messages: [], state: mockState.skport };
  }
  if (method === 'sign.skylandAddTokens') {
    mockState.skyland = { ...mockState.skyland, tokenCount: mockState.skyland.tokenCount + 1, maskedTokens: [...mockState.skyland.maskedTokens, 'sk_demo••••••1234'] };
    return mockState.skyland;
  }
  if (method === 'sign.skportAddTokens') {
    mockState.skport = { ...mockState.skport, tokenCount: mockState.skport.tokenCount + 1, maskedTokens: [...mockState.skport.maskedTokens, 'sp_demo••••••9876'] };
    return mockState.skport;
  }
  if (method === 'sign.skylandClearLogs') {
    mockState.skyland = { ...mockState.skyland, logs: [] };
    return mockState.skyland;
  }
  if (method === 'sign.skportClearLogs') {
    mockState.skport = { ...mockState.skport, logs: [] };
    return mockState.skport;
  }

  if (method === 'games.launch') {
    const iconName = (params?.iconName as string) || '';
    const game = mockState.games.find((g) => g.iconName === iconName);
    const sharedPeers = game
      ? mockState.games.filter(
          (g) =>
            g.gameId === game.gameId &&
            g.rootPath.toLowerCase() === game.rootPath.toLowerCase(),
        )
      : [];
    const payload = mockState.payloads.find((p) => p.iconName === iconName);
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
    if (game) mockState.runningGames.add(iconName);
    return true;
  }
  if (method === 'games.stop') {
    return mockState.runningGames.delete(String(params?.iconName ?? ''));
  }

  if (method === 'playtime.getStats') return isFreshPreview ? emptyPlaytimeStats() : previewPlaytimeStats();
  if (method === 'payloads.checkIntegrity') {
    const p = mockState.payloads.find((item) => item.iconName === params?.iconName);
    if (!p) throw new Error('未找到切服资源');
    return {
      iconName: p.iconName, version: p.version, checkedFiles: p.fileCount,
      status: p.directoryExists ? (p.supportsOnlineUpdate ? 'verified' : 'partial') : 'missing',
      message: p.directoryExists
        ? (p.supportsOnlineUpdate ? '文件校验通过（预览）' : '本地导入，缺少逐文件清单（预览）')
        : '未找到本地切服资源（预览）',
    };
  }
  if (method === 'payloads.list') return [...mockState.payloads];
  if (method === 'payloads.setAutoUpdate') {
    const iconName = (params?.iconName as string) || '';
    const enabled = Boolean(params?.enabled);
    mockState.payloads = mockState.payloads.map((p) =>
      p.iconName === iconName ? { ...p, autoUpdateEnabled: enabled } : p,
    );
    return [...mockState.payloads];
  }
  if (method === 'payloads.update') {
    const reqNames = Array.isArray(params?.iconNames)
      ? (params?.iconNames as string[])
      : [];
    const targetSet = new Set(
      reqNames.length > 0
        ? reqNames
        : mockState.payloads.filter((p) => p.supportsOnlineUpdate).map((p) => p.iconName),
    );
    mockState.payloads = mockState.payloads.map((p) => {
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
    return {
      profiles: [...mockState.payloads],
      results: mockState.payloads.filter((p) => p.supportsOnlineUpdate && targetSet.has(p.iconName))
        .map((p) => ({
          iconName: p.iconName, stage: 'Completed', version: p.version, currentFile: '',
          fileIndex: p.fileCount, fileCount: p.fileCount, downloadedBytes: p.totalBytes,
          totalBytes: p.totalBytes, done: true, failed: false, errorMessage: '',
        })),
    };
  }
  if (method === 'payloads.importFromDir') {
    mockState.payloads = mockState.payloads.map((p) => ({
      ...p,
      version: p.supportsOnlineUpdate ? (p.family === 'Endfield' ? '1.7.2' : '2.5.60') : '本地',
      fileCount: 12,
      totalBytes: p.totalBytes || 12_000_000,
      directoryExists: true,
      isCurrentVersion: true,
    }));
    return { importedCount: mockState.payloads.length, profiles: [...mockState.payloads] };
  }
  if (method === 'logs.get') return '[Preview Mode] TalosLauncher UI ready.';
  return {};
}

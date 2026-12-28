import { useEffect } from 'react';
import { UpdateAvailablePill } from '@launcher-kit/ui';
import {
  ArrowDownToLine,
  Database,
  Download,
  Minus,
  Settings,
  X,
} from 'lucide-react';
import { rpc } from '../bridge/client';
import { useLauncherStore } from '../store/useLauncherStore';
import { isWorking, useDownloadTasks } from '../store/downloadTasks';
import { GameDataPanel } from './GameDataPanel';
import { useFrostRefresh } from './StageFrost';
import { GameInfoHud } from './GameInfoHud';

const normalizeRootPath = (path: string) =>
  path.trim().replace(/[\\/]+$/, '').toLowerCase();

export function TitleBar() {
  const migration = useLauncherStore((s) => s.migration);
  const settings = useLauncherStore((s) => s.settings);
  const games = useLauncherStore((s) => s.games);
  const payloads = useLauncherStore((s) => s.payloads);
  const openModal = useLauncherStore((s) => s.openModal);
  const availableUpdate = useLauncherStore((s) => s.availableUpdate);
  const active = useDownloadTasks((tasks) => tasks.filter(isWorking).length);

  const missingPayloadCount = payloads.filter(
    (p) => p.supportsOnlineUpdate && p.autoUpdateEnabled && !p.directoryExists,
  ).length;

  const payloadByIcon = new Map(payloads.map((p) => [p.iconName, p]));
  const sharedGroups = new Map<string, string[]>();
  for (const g of games) {
    const normalized = normalizeRootPath(g.rootPath || '');
    if (!normalized) continue;
    const key = `${g.gameId}::${normalized}`;
    const list = sharedGroups.get(key) ?? [];
    if (!list.includes(g.iconName)) list.push(g.iconName);
    sharedGroups.set(key, list);
  }

  const sharedMissingPayloadIcons: string[] = [];
  for (const icons of sharedGroups.values()) {
    if (icons.length < 2) continue;
    for (const icon of icons) {
      const payload = payloadByIcon.get(icon);
      if (payload && !payload.directoryExists && !sharedMissingPayloadIcons.includes(icon)) {
        sharedMissingPayloadIcons.push(icon);
      }
    }
  }

  const allOnlinePayloadsEmpty =
    payloads.some((p) => p.supportsOnlineUpdate) &&
    payloads.every((p) => !p.directoryExists);

  const hasLegacyData =
    Boolean(migration?.configExists) || Boolean(migration?.detectedLoadPath);

  const showXelImportPill = hasLegacyData && !migration?.alreadyImportedAtUtc;

  const showPayloadPill =
    sharedMissingPayloadIcons.length > 0 ||
    (!settings?.payloadOnboardingDismissed &&
      allOnlinePayloadsEmpty &&
      !showXelImportPill);

  const refreshFrost = useFrostRefresh();
  useEffect(() => refreshFrost?.(), [showPayloadPill, Boolean(availableUpdate?.available), refreshFrost]);

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex h-[60px] items-center justify-between gap-3 px-5">
      {/* Left: compact channel/version pill */}
      <div className="pointer-events-auto min-w-0">
        <GameInfoHud />
      </div>

      {/* Draggable center region */}
      <div
        className="pointer-events-auto h-full min-w-12 flex-1 cursor-default"
        onMouseDown={(e) => {
          if (e.button === 0) void rpc('window.startDrag');
        }}
      />

      {/* Right: playtime pill, payload button, and 3 equal-level circular buttons */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-2">
        {showXelImportPill && (
          <button
            type="button"
            onClick={() => openModal('globalSettings', 'migration')}
            className="flex h-9 items-center gap-1.5 rounded-full bg-amber-400/24 px-3.5 text-xs font-medium text-amber-100 shadow-lg transition hover:bg-amber-400/34"
            title="检测到原版 XelLauncher 配置或切服资源，点击迁移"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            <span className="whitespace-nowrap">导入 Xel 数据</span>
          </button>
        )}

        {availableUpdate?.available && availableUpdate.latestVersion && (
          <UpdateAvailablePill
            version={availableUpdate.latestVersion}
            onClick={() => openModal('globalSettings', 'about')}
          />
        )}

        <GameDataPanel />

        <button
          type="button"
          title="下载任务中心"
          data-testid="open-downloads"
          aria-label={active ? `下载任务中心，${active} 项进行中` : '下载任务中心'}
          onClick={() => openModal('downloads')}
          className="hg-glass-btn relative flex h-9 w-9 items-center justify-center rounded-full text-zinc-100 shadow-lg"
        >
          <Download className="h-4 w-4" />
          {active > 0 && (
            <span className="absolute right-0.5 top-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-[var(--accent)] px-0.5 text-[9px] font-bold text-[var(--accent-fg)]">
              {active}
            </span>
          )}
        </button>

        {showPayloadPill ? (
          <button
            type="button"
            data-testid="payload-prompt-pill"
            onClick={() =>
              allOnlinePayloadsEmpty
                ? openModal('payloadOnboarding')
                : openModal('globalSettings', 'payloads')
            }
            className="hg-glass-btn flex h-9 items-center gap-1.5 rounded-full border border-amber-400/35 px-3.5 text-xs font-medium text-amber-100 shadow-lg"
            title={
              sharedMissingPayloadIcons.length > 0
                ? `检测到共用游戏目录尚缺 ${sharedMissingPayloadIcons.length} 个区服的切服资源，点击拉取`
                : '安装包未内置切服资源，点击按需拉取'
            }
          >
            <Database className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="whitespace-nowrap">下载切服资源</span>
          </button>
        ) : (
          <button
            type="button"
            data-testid="payload-manager-btn"
            onClick={() => openModal('globalSettings', 'payloads')}
            className="hg-glass-btn relative flex h-9 w-9 items-center justify-center rounded-full text-zinc-100 shadow-lg"
            title="切服资源管理 (load/)"
          >
            <Database className="h-4 w-4" />
            {missingPayloadCount > 0 && (
              <span
                className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: 'var(--accent)' }}
                title={`${missingPayloadCount} 个服区待拉取`}
              />
            )}
          </button>
        )}

        {/* Three equal-level 36px circular controls matching official top bar scale */}
        <button
          type="button"
          onClick={() => openModal('globalSettings', 'general')}
          className="hg-glass-btn flex h-9 w-9 items-center justify-center rounded-full text-zinc-100 shadow-lg"
          title="全局设置"
        >
          <Settings className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => void rpc('window.minimize')}
          className="hg-glass-btn flex h-9 w-9 items-center justify-center rounded-full text-zinc-100 shadow-lg"
          title="最小化"
        >
          <Minus className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => void rpc('window.close')}
          className="hg-glass-btn flex h-9 w-9 items-center justify-center rounded-full text-zinc-100 shadow-lg hover:!bg-red-500/85 hover:text-white"
          title="关闭"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}

import {
  ArrowDownToLine,
  Database,
  Minus,
  Settings,
  X,
} from 'lucide-react';
import { rpc } from '../bridge/client';
import { useLauncherStore } from '../store/useLauncherStore';
import { GameDataPanel } from './GameDataPanel';
import { GameInfoHud } from './GameInfoHud';

export function TitleBar() {
  const migration = useLauncherStore((s) => s.migration);
  const payloads = useLauncherStore((s) => s.payloads);
  const openModal = useLauncherStore((s) => s.openModal);

  const missingPayloadCount = payloads.filter(
    (p) => p.supportsOnlineUpdate && p.autoUpdateEnabled && !p.directoryExists,
  ).length;

  const hasLegacyData =
    Boolean(migration?.configExists) || Boolean(migration?.detectedLoadPath);

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex h-[60px] items-center justify-between gap-3 px-5">
      {/* Left: compact channel/version pill */}
      <div className="pointer-events-auto">
        <GameInfoHud />
      </div>

      {/* Draggable center region */}
      <div
        className="pointer-events-auto h-full flex-1 cursor-default"
        onMouseDown={(e) => {
          if (e.button === 0) void rpc('window.startDrag');
        }}
      />

      {/* Right: playtime pill, payload button, and 3 equal-level circular buttons */}
      <div className="pointer-events-auto flex items-center gap-2">
        {hasLegacyData && !migration?.alreadyImportedAtUtc && (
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

        <GameDataPanel />

        <button
          type="button"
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

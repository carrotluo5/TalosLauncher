import {
  ArrowDownToLine,
  Database,
  Minus,
  Settings,
  ShieldAlert,
  Square,
  Copy,
  X,
} from 'lucide-react';
import { rpc } from '../bridge/client';
import { useLauncherStore } from '../store/useLauncherStore';

export function TitleBar() {
  const settings = useLauncherStore((s) => s.settings);
  const migration = useLauncherStore((s) => s.migration);
  const payloads = useLauncherStore((s) => s.payloads);
  const windowState = useLauncherStore((s) => s.windowState);
  const openModal = useLauncherStore((s) => s.openModal);

  const missingPayloadCount = payloads.filter(
    (p) => p.supportsOnlineUpdate && p.autoUpdateEnabled && !p.directoryExists,
  ).length;

  const hasLegacyData =
    Boolean(migration?.configExists) || Boolean(migration?.detectedLoadPath);

  return (
    <header className="relative z-30 flex h-11 w-full shrink-0 items-center border-b border-white/8 bg-[#090B10]/70 px-3 backdrop-blur-md">
      {/* Brand mark */}
      <div className="flex items-center gap-2.5 pr-3">
        <div
          className="flex h-6 w-6 items-center justify-center border border-white/15 bg-black/50"
          style={{ clipPath: 'polygon(0 0, 100% 0, 100% 72%, 72% 100%, 0 100%)' }}
        >
          <span
            className="h-2.5 w-2.5"
            style={{ backgroundColor: 'var(--accent)' }}
          />
        </div>
        <div className="flex items-baseline gap-2">
          <span className="text-xs font-bold tracking-[0.2em] text-zinc-100">
            TALOS
          </span>
          <span className="font-mono-tech text-[10px] tracking-widest text-zinc-500">
            // LAUNCHER v{settings?.appVersion ?? '0.1.0'}
          </span>
        </div>
        {windowState.isElevated ? (
          <span className="rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 font-mono-tech text-[10px] font-medium text-emerald-300">
            ADMIN
          </span>
        ) : null}
      </div>

      {/* Draggable spacer */}
      <div
        className="h-full flex-1 cursor-default"
        onMouseDown={(e) => {
          if (e.button === 0) void rpc('window.startDrag');
        }}
        onDoubleClick={() => void rpc('window.toggleMaximize')}
      />

      {/* Utility actions + Window controls */}
      <div className="flex items-center gap-1.5">
        {hasLegacyData && !migration?.alreadyImportedAtUtc && (
          <button
            type="button"
            onClick={() => openModal('globalSettings', 'migration')}
            className="flex items-center gap-1.5 rounded border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-xs font-medium text-amber-200 transition hover:bg-amber-400/20"
            title="检测到原版 XelLauncher 配置或切服资源，点击迁移"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            <span className="whitespace-nowrap">导入 Xel 数据</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => openModal('globalSettings', 'payloads')}
          className="relative flex items-center gap-1.5 rounded border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-zinc-300 transition hover:border-white/20 hover:bg-white/10 hover:text-white"
          title="切服资源管理 (load/)"
        >
          <Database className="h-3.5 w-3.5" />
          <span className="whitespace-nowrap">切服资源</span>
          {missingPayloadCount > 0 && (
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: 'var(--accent)' }}
              title={`${missingPayloadCount} 个服区待拉取`}
            />
          )}
        </button>

        {!windowState.isElevated && (
          <button
            type="button"
            onClick={() => void rpc('window.relaunchAsAdmin')}
            className="flex h-7 items-center gap-1 rounded border border-white/10 bg-white/5 px-2 text-xs text-zinc-400 transition hover:border-white/20 hover:bg-white/10 hover:text-zinc-200"
            title="以管理员身份重启（硬链接切服/权限受限目录需要）"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => openModal('globalSettings', 'general')}
          className="flex h-7 w-7 items-center justify-center rounded border border-transparent text-zinc-300 transition hover:border-white/12 hover:bg-white/10 hover:text-white"
          title="全局设置"
        >
          <Settings className="h-4 w-4" />
        </button>

        <div className="mx-1 h-4 w-px bg-white/10" />

        <button
          type="button"
          onClick={() => void rpc('window.minimize')}
          className="flex h-7 w-8 items-center justify-center rounded text-zinc-400 transition hover:bg-white/10 hover:text-white"
          title="最小化"
        >
          <Minus className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => void rpc('window.toggleMaximize')}
          className="flex h-7 w-8 items-center justify-center rounded text-zinc-400 transition hover:bg-white/10 hover:text-white"
          title={windowState.isMaximized ? '还原' : '最大化'}
        >
          {windowState.isMaximized ? (
            <Copy className="h-3.5 w-3.5" />
          ) : (
            <Square className="h-3.5 w-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={() => void rpc('window.close')}
          className="flex h-7 w-8 items-center justify-center rounded text-zinc-400 transition hover:bg-red-500/80 hover:text-white"
          title="关闭"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}

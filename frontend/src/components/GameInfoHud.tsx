import { Clock, HardDrive, Link2, AlertTriangle, RefreshCw } from 'lucide-react';
import { useLauncherStore } from '../store/useLauncherStore';

export function GameInfoHud() {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const statuses = useLauncherStore((s) => s.statuses);
  const settings = useLauncherStore((s) => s.settings);
  const refreshStatus = useLauncherStore((s) => s.refreshStatus);
  const openModal = useLauncherStore((s) => s.openModal);

  const game = games.find((g) => g.iconName === selectedIconName);
  if (!game) return null;

  const status = statuses[game.iconName];
  const localVer = status?.localVersion || game.localVersion;
  const remoteVer = status?.remoteVersion;
  const isShared = status?.isSharedRoot;
  const isConflict = status?.state === 'conflict' || status?.sharedRootMode === 'Conflict';
  const playtime = status?.playtimeText || game.playtimeText;

  return (
    <div className="relative z-10 flex flex-col gap-2.5 max-w-[min(640px,54vw)]">
      {/* Title + target channel badge */}
      <div className="flex flex-wrap items-center gap-2.5">
        <span
          className="px-2 py-0.5 font-mono-tech text-[11px] font-bold uppercase tracking-wider shadow"
          style={{
            backgroundColor: 'var(--accent)',
            color: 'var(--accent-fg)',
            clipPath: 'polygon(0 0, calc(100% - 6px) 0, 100% 6px, 100% 100%, 0 100%)',
          }}
        >
          {game.channelLabel || game.channel}
        </span>
        <h1 className="text-2xl font-bold tracking-wide text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]">
          {game.displayName}
        </h1>
      </div>

      {/* Telemetry pills */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {localVer ? (
          <div className="flex items-center gap-1.5 rounded border border-white/15 bg-[#0B0E15]/75 px-2.5 py-1 text-zinc-200 backdrop-blur-md">
            <span className="text-zinc-400">本地版本</span>
            <span className="font-mono-tech font-semibold text-white">
              v{localVer}
            </span>
            {status?.hasUpdate && remoteVer && (
              <span
                className="ml-1 font-mono-tech font-semibold"
                style={{ color: 'var(--accent)' }}
              >
                → v{remoteVer}
              </span>
            )}
          </div>
        ) : game.rootPath ? (
          <div className="flex items-center gap-1.5 rounded border border-white/15 bg-[#0B0E15]/75 px-2.5 py-1 text-zinc-300 backdrop-blur-md">
            <HardDrive className="h-3.5 w-3.5 text-zinc-400" />
            <span>{status?.isInstalled ? '已定位客户端' : '目录未安装游戏'}</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => openModal('gameSettings')}
            className="flex items-center gap-1.5 rounded border border-amber-400/35 bg-amber-400/10 px-2.5 py-1 text-amber-200 backdrop-blur-md transition hover:bg-amber-400/20"
          >
            <HardDrive className="h-3.5 w-3.5" />
            <span>未绑定游戏目录（点击设置）</span>
          </button>
        )}

        {isConflict ? (
          <button
            type="button"
            onClick={() => openModal('gameSettings')}
            className="flex items-center gap-1.5 rounded border border-red-500/40 bg-red-500/15 px-2.5 py-1 text-red-200 backdrop-blur-md transition hover:bg-red-500/25"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>共享目录渠道冲突</span>
          </button>
        ) : isShared ? (
          <div className="flex items-center gap-1.5 rounded border border-white/15 bg-[#0B0E15]/75 px-2.5 py-1 text-zinc-200 backdrop-blur-md">
            <Link2 className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
            <span>
              {settings?.useHardLink ? '共用目录 · 硬链接运行时' : '共用目录 · 切服覆盖模式'}
            </span>
            {status?.detectedBaseChannel && status.detectedBaseChannel !== 'Unknown' && (
              <span className="font-mono-tech text-zinc-400">
                ({status.detectedBaseChannel})
              </span>
            )}
          </div>
        ) : null}

        {playtime && (
          <div className="flex items-center gap-1.5 rounded border border-white/15 bg-[#0B0E15]/75 px-2.5 py-1 text-zinc-300 backdrop-blur-md">
            <Clock className="h-3.5 w-3.5 text-zinc-400" />
            <span className="font-mono-tech">{playtime}</span>
          </div>
        )}

        <button
          type="button"
          onClick={() => void refreshStatus(game.iconName)}
          className="flex h-7 w-7 items-center justify-center rounded border border-white/12 bg-[#0B0E15]/75 text-zinc-400 backdrop-blur-md transition hover:border-white/25 hover:text-white"
          title="刷新游戏状态"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

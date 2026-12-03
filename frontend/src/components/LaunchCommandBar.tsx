import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  CloudDownload,
  Database,
  Download,
  FolderOpen,
  Loader2,
  MoreHorizontal,
  Pause,
  Play,
  Power,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { rpc } from '../bridge/client';
import { useLauncherStore } from '../store/useLauncherStore';
import { formatBytes, formatSpeed } from '../utils/format';

export function LaunchCommandBar() {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const statuses = useLauncherStore((s) => s.statuses);
  const accounts = useLauncherStore((s) => s.accounts);
  const selectedAccountId = useLauncherStore((s) => s.selectedAccountId);
  const setSelectedAccountId = useLauncherStore((s) => s.setSelectedAccountId);
  const launchBusy = useLauncherStore((s) => s.launchBusy);
  const speedHistory = useLauncherStore((s) => s.speedHistory);

  const launchGame = useLauncherStore((s) => s.launchGame);
  const startUpdate = useLauncherStore((s) => s.startUpdate);
  const pauseUpdate = useLauncherStore((s) => s.pauseUpdate);
  const startPreload = useLauncherStore((s) => s.startPreload);
  const startRepair = useLauncherStore((s) => s.startRepair);
  const clearCache = useLauncherStore((s) => s.clearCache);
  const openModal = useLauncherStore((s) => s.openModal);

  const [accountOpen, setAccountOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const game = games.find((g) => g.iconName === selectedIconName);
  const status = game ? statuses[game.iconName] : undefined;
  const accState = game ? accounts[game.iconName] : undefined;

  const enabledAccounts = useMemo(
    () => (accState?.accounts ?? []).filter((a) => a.isEnabled),
    [accState],
  );
  const selectedAccount =
    enabledAccounts.find((a) => a.id === selectedAccountId) ?? enabledAccounts[0];

  if (!game) return null;

  const isBusy = Boolean(launchBusy[game.iconName]);
  const state = status?.state ?? (game.rootPath ? 'ready' : 'unknown');
  const isDownloading = state === 'downloading';
  const isRepairing = state === 'repairing';
  const isRunning = state === 'running' || Boolean(status?.isRunning);
  const isConflict = state === 'conflict';

  const handlePrimaryClick = () => {
    if (isBusy || isRunning || isRepairing) return;
    if (isConflict) {
      openModal('gameSettings');
      return;
    }
    if (isDownloading) {
      if (status?.canPause) void pauseUpdate(game.iconName);
      return;
    }
    if (
      game.supportsGameManagement &&
      (state === 'notInstalled' || state === 'hasUpdate' || state === 'paused')
    ) {
      void startUpdate(game.iconName);
      return;
    }
    void launchGame(game.iconName);
  };

  const renderPrimaryContent = () => {
    if (isBusy) {
      return (
        <>
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>启动处理中...</span>
        </>
      );
    }
    if (isRunning) {
      return (
        <>
          <Play className="h-5 w-5" />
          <span>游戏运行中</span>
        </>
      );
    }
    if (isRepairing) {
      return (
        <>
          <ShieldCheck className="h-5 w-5 animate-pulse" />
          <span>校验修复中</span>
        </>
      );
    }
    if (isConflict) {
      return (
        <>
          <AlertTriangle className="h-5 w-5" />
          <span>目录渠道冲突</span>
        </>
      );
    }
    if (isDownloading) {
      return status?.canPause ? (
        <>
          <Pause className="h-5 w-5" />
          <span>暂停下载</span>
        </>
      ) : (
        <>
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>正在应用更新</span>
        </>
      );
    }
    if (game.supportsGameManagement && state === 'notInstalled') {
      return (
        <>
          <Download className="h-5 w-5" />
          <span>{game.rootPath ? '下载安装' : '选择目录安装'}</span>
        </>
      );
    }
    if (game.supportsGameManagement && state === 'hasUpdate') {
      return (
        <>
          <RefreshCw className="h-5 w-5" />
          <span>更新游戏</span>
        </>
      );
    }
    if (game.supportsGameManagement && state === 'paused') {
      return (
        <>
          <Download className="h-5 w-5" />
          <span>继续下载</span>
        </>
      );
    }
    if (!game.rootPath) {
      return (
        <>
          <FolderOpen className="h-5 w-5" />
          <span>绑定目录启动</span>
        </>
      );
    }
    return (
      <>
        <Power className="h-5 w-5" />
        <span>开始游戏</span>
      </>
    );
  };

  const showAccountControls =
    game.supportsAccountSwitch && game.accountSwitchEnabled;
  const showPreload = Boolean(status?.hasPreload);
  const samples = speedHistory[game.iconName] ?? [];

  return (
    <div className="relative z-20 flex flex-col items-end gap-2.5">
      {/* Live download / repair telemetry card */}
      {(isDownloading || isRepairing) && status && (
        <div className="w-[340px] rounded-xl border border-white/14 bg-[#0B0E15]/88 p-3 shadow-2xl backdrop-blur-md">
          <div className="flex items-center justify-between text-xs">
            <span className="truncate font-medium text-zinc-200">
              {status.operationStage || (isRepairing ? '校验游戏中...' : '下载中...')}
            </span>
            <span
              className="ml-2 shrink-0 font-mono-tech font-semibold"
              style={{ color: 'var(--accent)' }}
            >
              {status.progressPercent.toFixed(1)}%
            </span>
          </div>

          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full transition-all duration-200"
              style={{
                width: `${Math.min(100, Math.max(2, status.progressPercent))}%`,
                backgroundColor: 'var(--accent)',
              }}
            />
          </div>

          <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-400 font-mono-tech">
            <span>
              {status.totalBytes > 0
                ? `${formatBytes(status.downloadedBytes)} / ${formatBytes(status.totalBytes)}`
                : '计算资源中...'}
            </span>
            {isDownloading && status.speedBytesPerSec > 0 && (
              <span className="text-zinc-200">
                {formatSpeed(status.speedBytesPerSec)}
              </span>
            )}
          </div>

          {samples.length > 1 && (
            <SpeedSparkline samples={samples} />
          )}
        </div>
      )}

      {/* Command bar cluster */}
      <div className="flex items-center gap-2 rounded-2xl border border-white/14 bg-[#0B0E15]/82 p-2 shadow-2xl backdrop-blur-md">
        {showAccountControls && (
          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => openModal('accounts')}
              title="管理账号快照"
              className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-zinc-200 transition hover:border-white/25 hover:bg-white/12 hover:text-white"
            >
              <Users className="h-5 w-5" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setAccountOpen((o) => !o)}
                className="flex h-12 min-w-[144px] max-w-[200px] items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.05] px-3.5 text-sm text-zinc-100 transition hover:border-white/25 hover:bg-white/10"
              >
                <span className="truncate">
                  {selectedAccount?.remark || '未添加账号'}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
              </button>

              {accountOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setAccountOpen(false)}
                  />
                  <div className="absolute bottom-full left-0 z-40 mb-2 w-52 rounded-xl border border-white/15 bg-[#10141F]/95 p-1.5 shadow-2xl backdrop-blur-xl">
                    {enabledAccounts.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountOpen(false);
                          openModal('accounts');
                        }}
                        className="w-full rounded-lg px-3 py-2 text-left text-xs text-zinc-300 hover:bg-white/10"
                      >
                        暂无可用账号，点击添加 →
                      </button>
                    ) : (
                      enabledAccounts.map((acc) => {
                        const active = acc.id === selectedAccount?.id;
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            onClick={() => {
                              setSelectedAccountId(acc.id);
                              setAccountOpen(false);
                            }}
                            className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs transition ${
                              active
                                ? 'bg-white/12 font-semibold text-white'
                                : 'text-zinc-300 hover:bg-white/8'
                            }`}
                          >
                            <span className="truncate">{acc.remark}</span>
                            {acc.isDefault && (
                              <span
                                className="ml-2 shrink-0 text-[10px]"
                                style={{ color: 'var(--accent)' }}
                              >
                                默认
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {showPreload && (
          <button
            type="button"
            onClick={() => void startPreload(game.iconName)}
            title={
              status?.preloadCompleted
                ? `预下载已完成 (${status.preloadVersion})`
                : `预下载新版本 ${status?.preloadVersion ?? ''}`
            }
            className="flex h-12 items-center gap-2 rounded-xl border border-white/12 bg-white/[0.06] px-3.5 text-xs font-medium text-zinc-100 transition hover:border-white/25 hover:bg-white/12"
          >
            {status?.preloadCompleted ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            ) : (
              <CloudDownload
                className="h-4 w-4"
                style={{ color: 'var(--accent)' }}
              />
            )}
            <span className="whitespace-nowrap">
              {status?.preloadCompleted ? '已预下载' : '预下载'}
            </span>
          </button>
        )}

        {/* Primary chamfered action CTA */}
        <button
          type="button"
          disabled={isBusy || isRunning || isRepairing || (isDownloading && !status?.canPause)}
          onClick={handlePrimaryClick}
          className="chamfer-btn flex h-12 min-w-[196px] items-center justify-center gap-2.5 px-7 text-sm font-bold tracking-wide transition-all whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-65 hover:brightness-105 active:scale-[0.985]"
          style={{
            backgroundColor: isConflict
              ? '#EF4444'
              : isRunning
                ? '#10B981'
                : 'var(--accent)',
            color: isConflict || isRunning ? '#FFFFFF' : 'var(--accent-fg)',
            boxShadow: `0 0 26px var(--accent-glow)`,
          }}
        >
          {renderPrimaryContent()}
        </button>

        {/* Overflow menu */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            title="更多操作"
            className="flex h-12 w-11 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-zinc-300 transition hover:border-white/25 hover:bg-white/12 hover:text-white"
          >
            <MoreHorizontal className="h-5 w-5" />
          </button>

          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setMenuOpen(false)}
              />
              <div className="absolute bottom-full right-0 z-40 mb-2 w-52 rounded-xl border border-white/15 bg-[#10141F]/95 p-1.5 shadow-2xl backdrop-blur-xl">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    openModal('gameSettings');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/10"
                >
                  <Settings2 className="h-4 w-4 text-zinc-400" />
                  <span>游戏设置与目录</span>
                </button>

                {game.supportsGameManagement && game.rootPath && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void startRepair(game.iconName);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/10"
                  >
                    <ShieldCheck className="h-4 w-4 text-zinc-400" />
                    <span>验证并修复完整性</span>
                  </button>
                )}

                {game.rootPath && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void rpc('settings.openDir', {
                        kind: 'custom',
                        path: game.rootPath,
                      });
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/10"
                  >
                    <FolderOpen className="h-4 w-4 text-zinc-400" />
                    <span>打开游戏目录</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    openModal('globalSettings', 'payloads');
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/10"
                >
                  <Database className="h-4 w-4 text-zinc-400" />
                  <span>切服资源管理 (load/)</span>
                </button>

                {game.supportsGameManagement && game.rootPath && (
                  <>
                    <div className="my-1 h-px bg-white/10" />
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        void clearCache(game.iconName);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-amber-300 transition hover:bg-amber-500/15"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>清理下载缓存</span>
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function SpeedSparkline({ samples }: { samples: number[] }) {
  const max = Math.max(...samples, 1024 * 1024);
  const w = 314;
  const h = 24;
  const points = samples
    .map((v, i) => {
      const x = (i / Math.max(1, samples.length - 1)) * w;
      const y = h - (v / max) * (h - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="mt-1.5 h-6 w-full overflow-visible opacity-80"
    >
      <polyline
        fill="none"
        stroke="var(--accent)"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        points={points}
      />
    </svg>
  );
}

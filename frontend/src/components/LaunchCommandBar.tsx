import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  CloudDownload,
  Database,
  Download,
  FolderOpen,
  Loader2,
  Menu,
  Pause,
  Play,
  RefreshCw,
  Settings2,
  ShieldCheck,
  Square,
  Trash2,
  Users,
} from 'lucide-react';
import { FrostLayer } from './StageFrost';
import { rpc } from '../bridge/client';
import {
  canLaunchWithAccount,
  resolveEffectiveAccountId,
  useLauncherStore,
} from '../store/useLauncherStore';
import { formatBytes, formatSpeed } from '../utils/format';

export function LaunchCommandBar() {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const statuses = useLauncherStore((s) => s.statuses);
  const accounts = useLauncherStore((s) => s.accounts);
  const selectedAccountIds = useLauncherStore((s) => s.selectedAccountIds);
  const setSelectedAccountId = useLauncherStore((s) => s.setSelectedAccountId);
  const launchBusy = useLauncherStore((s) => s.launchBusy);
  const stopBusy = useLauncherStore((s) => s.stopBusy);
  const speedHistory = useLauncherStore((s) => s.speedHistory);

  const launchGame = useLauncherStore((s) => s.launchGame);
  const stopGame = useLauncherStore((s) => s.stopGame);
  const startUpdate = useLauncherStore((s) => s.startUpdate);
  const pauseUpdate = useLauncherStore((s) => s.pauseUpdate);
  const startPreload = useLauncherStore((s) => s.startPreload);
  const startRepair = useLauncherStore((s) => s.startRepair);
  const clearCache = useLauncherStore((s) => s.clearCache);
  const openModal = useLauncherStore((s) => s.openModal);

  const [accountOpen, setAccountOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setAccountOpen(false);
    setMenuOpen(false);
  }, [selectedIconName]);

  const game = games.find((g) => g.iconName === selectedIconName);
  const status = game ? statuses[game.iconName] : undefined;
  const accState = game ? accounts[game.iconName] : undefined;

  const launchAccounts = useMemo(
    () => (accState?.accounts ?? []).filter(canLaunchWithAccount),
    [accState],
  );
  const resolvedAccountId = game
    ? resolveEffectiveAccountId(accState, selectedAccountIds[game.iconName])
    : '';
  const selectedAccount = launchAccounts.find((a) => a.id === resolvedAccountId);

  if (!game) return null;

  const isLaunching = Boolean(launchBusy[game.iconName]);
  const isStopping = Boolean(stopBusy[game.iconName]);
  const state = status?.state ?? (game.rootPath ? 'ready' : 'unknown');
  const isDownloading = state === 'downloading';
  const isPausing = state === 'pausing';
  const isRepairing = state === 'repairing';
  const isRunning = state === 'running' || Boolean(status?.isRunning);
  const canStop = isRunning && Boolean(status?.canStop);
  const isConflict = state === 'conflict';

  const handlePrimaryClick = () => {
    if (isLaunching || isStopping) return;
    if (isRunning) {
      if (canStop) void stopGame(game.iconName);
      return;
    }
    if (isRepairing || isPausing) return;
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
    if (isLaunching || isStopping) {
      return (
        <>
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>{isStopping ? '正在停止...' : '启动处理中...'}</span>
        </>
      );
    }
    if (isRunning) {
      return (
        <>
          {canStop ? <Square className="h-5 w-5" /> : <Play className="h-5 w-5" />}
          <span>{canStop ? '停止游戏' : '游戏运行中'}</span>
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
    if (isPausing) {
      return (
        <>
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>正在暂停...</span>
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
        <OutlinedCirclePlayIcon />
        <span>开始游戏</span>
      </>
    );
  };

  const showAccountControls =
    game.supportsAccountSwitch && game.accountSwitchEnabled;
  const showPreload = Boolean(status?.hasPreload);
  const samples = speedHistory[game.iconName] ?? [];
  const primaryDisabled = isLaunching || isStopping || (isRunning
    ? !canStop
    : isRepairing || isPausing || (isDownloading && !status?.canPause));
  const showStopStyle = canStop || isStopping;
  const pillBg = showStopStyle ? '#B91C1C' : isConflict ? '#EF4444' : isRunning ? '#10B981' : 'var(--accent)';
  const pillFg = showStopStyle || isConflict || isRunning ? '#FFFFFF' : 'var(--accent-fg)';

  return (
    <div className="relative z-20 flex flex-col items-end gap-2.5">
      {/* Live download / repair telemetry card */}
      {(isDownloading || isPausing || isRepairing) && status && (
        <div className="relative w-[340px] rounded-[14px] hg-popover p-3.5">
          <FrostLayer />
          <div className="flex items-center justify-between text-xs">
            <span className="truncate font-medium text-zinc-100">
              {status.operationStage || (isRepairing ? '校验游戏中...' : isPausing ? '正在暂停下载...' : '下载中...')}
            </span>
            <span
              className="ml-2 shrink-0 font-mono-tech font-semibold"
              style={{ color: 'var(--accent)' }}
            >
              {status.progressPercent.toFixed(1)}%
            </span>
          </div>

          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/12">
            <div
              className="h-full transition-all duration-200"
              style={{
                width: `${Math.min(100, Math.max(2, status.progressPercent))}%`,
                backgroundColor: 'var(--accent)',
              }}
            />
          </div>

          <div className="mt-2 flex items-center justify-between font-mono-tech text-[11px] text-zinc-300">
            <span>
              {status.totalBytes > 0
                ? `${formatBytes(status.downloadedBytes)} / ${formatBytes(status.totalBytes)}`
                : '计算资源中...'}
            </span>
            {isDownloading && status.speedBytesPerSec > 0 && (
              <span className="text-white">
                {formatSpeed(status.speedBytesPerSec)}
              </span>
            )}
          </div>

          {samples.length > 1 && <SpeedSparkline samples={samples} />}
        </div>
      )}

      {/* Command bar row */}
      <div className="flex items-center gap-2.5">
        {showAccountControls && (
          <div className="relative flex items-center gap-2">
            <button
              type="button"
              onClick={() => openModal('accounts')}
              title="管理账号快照"
              className="hg-glass-btn flex h-11 w-11 items-center justify-center rounded-full text-zinc-100 shadow-lg"
            >
              <Users className="h-4.5 w-4.5" />
            </button>

            <div className="relative">
              <button
                type="button"
                data-testid="account-switcher-btn"
                data-selected-account-id={resolvedAccountId}
                onClick={() => setAccountOpen((o) => !o)}
                className="hg-glass-btn flex h-11 min-w-[126px] max-w-[172px] items-center justify-between gap-2 rounded-full px-4 text-xs text-white shadow-lg"
              >
                <span className="truncate">
                  {selectedAccount?.remark || '暂无可切换账号'}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-300" />
              </button>

              {accountOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setAccountOpen(false)}
                  />
                  <div className="absolute bottom-full left-0 z-40 mb-2 w-56 rounded-[14px] hg-popover p-1.5">
                    <FrostLayer />
                    {launchAccounts.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAccountOpen(false);
                          openModal('accounts');
                        }}
                        className="w-full rounded-lg px-3 py-2 text-left text-xs text-zinc-300 hover:bg-white/10"
                      >
                        暂无可切换账号，点击管理
                      </button>
                    ) : (
                      launchAccounts.map((acc) => {
                        const active = acc.id === selectedAccount?.id;
                        return (
                          <button
                            key={acc.id}
                            type="button"
                            data-testid={`account-option-${acc.id}`}
                            onClick={() => {
                              setSelectedAccountId(game.iconName, acc.id);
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
            className="hg-glass-btn flex h-11 items-center gap-2 rounded-full px-4 text-xs font-medium text-white shadow-lg"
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

        {/* Official 2-in-1 Start Pill + Embedded Menu Circle (Image 3) */}
        <div
          className="relative flex h-[56px] min-w-[238px] items-center rounded-full p-[5px] transition-shadow"
          style={{
            backgroundColor: pillBg,
            color: pillFg,
            boxShadow: `0 10px 28px var(--accent-glow)`,
          }}
        >
          <button
            type="button"
            disabled={primaryDisabled}
            title={canStop ? '强制停止当前游戏进程' : undefined}
            onClick={handlePrimaryClick}
            className="flex h-full flex-1 items-center justify-center gap-2.5 rounded-l-full pl-3.5 pr-2 text-[16px] font-bold tracking-wide whitespace-nowrap transition hover:brightness-105 active:scale-[0.985] disabled:cursor-not-allowed disabled:opacity-65"
          >
            {renderPrimaryContent()}
          </button>

          {/* Embedded dark circular options button inside the Start pill */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              title="更多操作"
              className="flex h-[46px] w-[46px] items-center justify-center rounded-full bg-[#1C1C14]/80 text-white transition hover:bg-[#1C1C14]/92 active:scale-95"
            >
              <Menu className="h-5 w-5" />
            </button>

            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setMenuOpen(false)}
                />
                <div className="absolute bottom-full right-0 z-40 mb-3 w-52 rounded-[14px] hg-popover p-1.5">
                  <FrostLayer />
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

                  <button
                    type="button"
                    data-testid="playtime-menu"
                    onClick={() => {
                      setMenuOpen(false);
                      openModal('playtime');
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/10"
                  >
                    <BarChart3 className="h-4 w-4 text-zinc-400" />
                    <span>游戏时长统计</span>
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
    </div>
  );
}

function OutlinedCirclePlayIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className="h-[22px] w-[22px] shrink-0"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeWidth="2.1" />
      <polygon points="10.2,8.4 16.2,12 10.2,15.6" fill="currentColor" />
    </svg>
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

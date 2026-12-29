import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudDownload,
  Download,
  FolderOpen,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Square,
} from 'lucide-react';
import {
  canLaunchWithAccount,
  resolveEffectiveAccountId,
  useLauncherStore,
} from '../store/useLauncherStore';
import { AccountSwitcherControl } from './launchBar/AccountSwitcherControl';
import { DownloadTelemetryCard } from './launchBar/DownloadTelemetryCard';
import { LaunchActionMenu } from './launchBar/LaunchActionMenu';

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
        <DownloadTelemetryCard
          status={status}
          isDownloading={isDownloading}
          isPausing={isPausing}
          isRepairing={isRepairing}
          samples={samples}
        />
      )}

      {/* Command bar row */}
      <div className="flex items-center gap-2.5">
        {showAccountControls && (
          <AccountSwitcherControl
            iconName={game.iconName}
            launchAccounts={launchAccounts}
            resolvedAccountId={resolvedAccountId}
            selectedAccount={selectedAccount}
            accountOpen={accountOpen}
            onToggleOpen={() => setAccountOpen((o) => !o)}
            onClose={() => setAccountOpen(false)}
            onOpenManager={() => openModal('accounts')}
            onSelectAccount={setSelectedAccountId}
          />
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

        {/* Official 2-in-1 Start Pill + Embedded Menu Circle */}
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

          <LaunchActionMenu
            game={game}
            menuOpen={menuOpen}
            onToggleOpen={() => setMenuOpen((o) => !o)}
            onClose={() => setMenuOpen(false)}
            onOpenGameSettings={() => openModal('gameSettings')}
            onOpenPlaytime={() => openModal('playtime')}
            onOpenPayloads={() => openModal('globalSettings', 'payloads')}
            onStartRepair={(icon) => void startRepair(icon)}
            onClearCache={(icon) => void clearCache(icon)}
          />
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

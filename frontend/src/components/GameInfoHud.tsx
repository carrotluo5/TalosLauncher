import { useState } from 'react';
import { AlertTriangle, HardDrive, Link2, RefreshCw } from 'lucide-react';
import { useLauncherStore } from '../store/useLauncherStore';

const CHANNEL_LABEL_MAP: Record<string, string> = {
  Official: '官服',
  Bilibili: 'B服',
  Global: '国际服',
  GooglePlay: 'Play',
  Steam: 'Steam',
};

function formatChannelBadge(channel: string, channelLabel: string): string {
  return CHANNEL_LABEL_MAP[channel] ?? CHANNEL_LABEL_MAP[channelLabel] ?? channelLabel ?? channel;
}

function stripChannelSuffix(displayName: string): string {
  return displayName.replace(/\s*[（(](官服|B服|国际服|GooglePlay|Google Play|Steam)[)）]\s*$/i, '').trim();
}

export function GameInfoHud() {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const status = useLauncherStore((s) => s.statuses[s.selectedIconName]);
  const settings = useLauncherStore((s) => s.settings);
  const refreshStatus = useLauncherStore((s) => s.refreshStatus);
  const refreshMedia = useLauncherStore((s) => s.refreshMedia);
  const pushToast = useLauncherStore((s) => s.pushToast);
  const openModal = useLauncherStore((s) => s.openModal);

  const [refreshing, setRefreshing] = useState(false);

  const game = games.find((g) => g.iconName === selectedIconName);
  if (!game) return null;

  const localVer = status?.localVersion || game.localVersion;
  const remoteVer = status?.remoteVersion;
  const isShared = status?.isSharedRoot;
  const isConflict = status?.state === 'conflict' || status?.sharedRootMode === 'Conflict';
  const badgeLabel = formatChannelBadge(game.channel, game.channelLabel);

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      const [statusOk, mediaOk] = await Promise.all([
        refreshStatus(game.iconName),
        refreshMedia(game.iconName, true),
        new Promise((r) => setTimeout(r, 420)),
      ]);
      if (statusOk && mediaOk) pushToast('info', '已刷新当前区服状态与最新资讯');
      else pushToast('warn', '部分信息未能刷新，已保留上次的内容。');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : '刷新失败');
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="hg-glass relative z-10 flex h-9 items-center gap-2 rounded-full px-3 text-xs text-zinc-100">
      <span
        className="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wide shadow"
        style={{
          backgroundColor: 'var(--accent)',
          color: 'var(--accent-fg)',
        }}
      >
        {badgeLabel}
      </span>

      <span className="min-w-0 max-w-[220px] truncate font-semibold text-white" title={game.displayName}>
        {stripChannelSuffix(game.displayName)}
      </span>

      {localVer ? (
        <span className="truncate font-mono-tech text-[11px] text-zinc-200">
          v{localVer}
          {status?.hasUpdate && remoteVer ? (
            <span className="ml-1 font-bold" style={{ color: 'var(--accent)' }}>
              → v{remoteVer}
            </span>
          ) : null}
        </span>
      ) : !game.rootPath ? (
        <button
          type="button"
          onClick={() => openModal('gameSettings')}
          className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-amber-400/20 px-2 py-0.5 text-[11px] text-amber-200 transition hover:bg-amber-400/30"
          title="点击设置游戏目录"
        >
          <HardDrive className="h-3 w-3" />
          <span>未绑定目录</span>
        </button>
      ) : null}

      {isConflict ? (
        <button
          type="button"
          onClick={() => openModal('gameSettings')}
          className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-red-500/25 px-2 py-0.5 text-[11px] text-red-200 transition hover:bg-red-500/35"
          title="共享目录渠道冲突，点击处理"
        >
          <AlertTriangle className="h-3 w-3" />
          <span>冲突</span>
        </button>
      ) : isShared ? (
        <span
          className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-white/[0.08] px-2 py-0.5 text-[11px] text-zinc-200"
          title={
            settings?.useHardLink
              ? `使用硬链接共用本地客户端${status?.detectedBaseChannel ? `（磁盘底层客户端：${status.detectedBaseChannel}）` : ''}，启动时自动链接至当前所选区服`
              : `多个区服共用同一个安装目录${status?.detectedBaseChannel ? `（当前磁盘覆盖文件来自：${status.detectedBaseChannel}）` : ''}，切换启动时会自动应用对应区服配置`
          }
        >
          <Link2 className="h-3 w-3" style={{ color: 'var(--accent)' }} />
          <span>{settings?.useHardLink ? '硬链接共用' : '共用目录'}</span>
        </span>
      ) : null}

      <button
        type="button"
        disabled={refreshing}
        onClick={() => void handleRefresh()}
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-zinc-200 transition hover:bg-white/16 hover:text-white disabled:opacity-60"
        title="立即刷新本地版本、更新状态与公告资讯"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
      </button>
    </div>
  );
}

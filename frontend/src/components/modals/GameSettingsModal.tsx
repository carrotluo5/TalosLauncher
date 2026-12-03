import { useState } from 'react';
import { FolderOpen, ShieldCheck, Trash2, Video } from 'lucide-react';
import { rpc } from '../../bridge/client';
import { useLauncherStore } from '../../store/useLauncherStore';
import { ModalShell } from './ModalShell';

export function GameSettingsModal() {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const statuses = useLauncherStore((s) => s.statuses);
  const settings = useLauncherStore((s) => s.settings);
  const updateGameSettings = useLauncherStore((s) => s.updateGameSettings);
  const startRepair = useLauncherStore((s) => s.startRepair);
  const clearCache = useLauncherStore((s) => s.clearCache);
  const removeGame = useLauncherStore((s) => s.removeGame);
  const refreshMedia = useLauncherStore((s) => s.refreshMedia);
  const pushToast = useLauncherStore((s) => s.pushToast);
  const closeModal = useLauncherStore((s) => s.closeModal);

  const game = games.find((g) => g.iconName === selectedIconName);
  const status = game ? statuses[game.iconName] : undefined;

  const [rootPath, setRootPath] = useState(game?.rootPath ?? '');
  const [accountSwitch, setAccountSwitch] = useState(
    game?.accountSwitchEnabled ?? false,
  );
  const [customArgsEnabled, setCustomArgsEnabled] = useState(
    game?.customLaunchArgsEnabled ?? false,
  );
  const [customArgs, setCustomArgs] = useState(game?.customLaunchArgs ?? '');
  const [independentClient, setIndependentClient] = useState(
    game?.independentChannelClient ?? false,
  );
  const [saving, setSaving] = useState(false);

  if (!game) return null;

  const currentVideoPath =
    settings?.customVideoBgPaths?.[game.iconName] ?? '';

  const handleBrowse = async () => {
    const picked = await rpc<string | null>('dialog.pickFolder', {
      title: `选择 ${game.displayName} 游戏根目录`,
      initialDirectory: rootPath || undefined,
    });
    if (picked) setRootPath(picked);
  };

  const handlePickVideo = async () => {
    const picked = await rpc<string | null>('dialog.pickVideoFile', {
      title: `选择 ${game.displayName} 背景视频 (MP4 / WebM)`,
    });
    if (!picked) return;
    await rpc('media.setCustomVideo', {
      iconName: game.iconName,
      filePath: picked,
    });
    await refreshMedia(game.iconName, false);
    const updatedSettings = await rpc<typeof settings>('settings.get');
    useLauncherStore.setState({ settings: updatedSettings });
    pushToast('success', '已设置动态视频背景。');
  };

  const handleClearVideo = async () => {
    await rpc('media.setCustomVideo', {
      iconName: game.iconName,
      filePath: '',
    });
    await refreshMedia(game.iconName, false);
    const updatedSettings = await rpc<typeof settings>('settings.get');
    useLauncherStore.setState({ settings: updatedSettings });
    pushToast('info', '已清除自定义视频背景。');
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await updateGameSettings(game.iconName, {
        rootPath,
        accountSwitchEnabled: accountSwitch,
        customLaunchArgsEnabled: customArgsEnabled,
        customLaunchArgs: customArgs,
        independentChannelClient: independentClient,
      });
      pushToast('success', '游戏设置已保存。');
      closeModal();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={`游戏设置 — ${game.displayName}`}
      subtitle={`渠道标识：${game.iconName} · ${game.channelLabel}`}
      widthClass="w-[680px]"
      onClose={closeModal}
      footer={
        <>
          <button
            type="button"
            onClick={closeModal}
            className="rounded-xl border border-white/12 px-4 py-2 text-xs text-zinc-300 transition hover:bg-white/10"
          >
            取消
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="rounded-xl px-5 py-2 text-xs font-bold transition hover:brightness-110 disabled:opacity-50"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--accent-fg)',
            }}
          >
            {saving ? '保存中...' : '保存设置'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        {/* Game root directory */}
        <div className="flex flex-col gap-2">
          <label className="text-xs font-semibold text-zinc-200">
            游戏安装根目录
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={rootPath}
              onChange={(e) => setRootPath(e.target.value)}
              placeholder="例如 D:\Hypergryph Launcher\games\Arknights Endfield"
              className="flex-1 rounded-xl border border-white/15 bg-black/40 px-3.5 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-white/40 font-mono-tech"
            />
            <button
              type="button"
              onClick={() => void handleBrowse()}
              className="flex shrink-0 items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3.5 py-2 text-xs text-zinc-200 transition hover:bg-white/15"
            >
              <FolderOpen className="h-4 w-4" />
              <span>浏览</span>
            </button>
          </div>
          {status?.isSharedRoot && (
            <p className="text-[11px] text-zinc-400">
              当前目录与 [{status.sharedChannels.join(' / ')}] 共用同一物理客户端；
              {status.detectedBaseChannel && status.detectedBaseChannel !== 'Unknown'
                ? ` 物理底座渠道：${status.detectedBaseChannel}`
                : ''}
            </p>
          )}
        </div>

        {/* Toggles */}
        <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.025] p-4">
          {game.supportsAccountSwitch && (
            <label className="flex cursor-pointer items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-white">启用多账号无感切换</div>
                <div className="text-xs text-zinc-400">
                  在主操作栏显示账号选择框并自动恢复对应登录缓存
                </div>
              </div>
              <input
                type="checkbox"
                checked={accountSwitch}
                onChange={(e) => setAccountSwitch(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
          )}

          {(game.iconName === 'Arknights' || game.iconName === 'BiliArknights') && (
            <label className="flex cursor-pointer items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-white">独立渠道客户端</div>
                <div className="text-xs text-zinc-400">
                  若该目录已为纯净独立渠道安装，启动时不再部署切服覆盖文件
                </div>
              </div>
              <input
                type="checkbox"
                checked={independentClient}
                onChange={(e) => setIndependentClient(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
          )}

          <div className="flex flex-col gap-2">
            <label className="flex cursor-pointer items-center justify-between gap-4">
              <div>
                <div className="text-sm font-medium text-white">自定义启动参数</div>
                <div className="text-xs text-zinc-400">
                  启动游戏进程时附加自定义命令行参数
                </div>
              </div>
              <input
                type="checkbox"
                checked={customArgsEnabled}
                onChange={(e) => setCustomArgsEnabled(e.target.checked)}
                className="h-4 w-4 accent-[var(--accent)]"
              />
            </label>
            {customArgsEnabled && (
              <input
                type="text"
                value={customArgs}
                onChange={(e) => setCustomArgs(e.target.value)}
                placeholder="例如 -popupwindow -screen-width 1920"
                className="rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white placeholder-zinc-500 outline-none focus:border-white/40 font-mono-tech"
              />
            )}
          </div>
        </div>

        {/* Custom dynamic video background */}
        <div className="flex items-center justify-between gap-4 rounded-xl border border-white/10 bg-white/[0.025] p-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-medium text-white">
              <Video className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              <span>动态视频背景（可选）</span>
            </div>
            <div className="mt-0.5 truncate text-xs text-zinc-400">
              {currentVideoPath ? `已绑定：${currentVideoPath}` : '未设置自定义 MP4/WebM 动态壁纸'}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {currentVideoPath && (
              <button
                type="button"
                onClick={() => void handleClearVideo()}
                className="rounded-lg border border-white/12 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/10"
              >
                清除
              </button>
            )}
            <button
              type="button"
              onClick={() => void handlePickVideo()}
              className="rounded-lg border border-white/15 bg-white/8 px-3 py-1.5 text-xs text-white hover:bg-white/15"
            >
              选择视频
            </button>
          </div>
        </div>

        {/* Maintenance actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2">
            {game.supportsGameManagement && rootPath && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    closeModal();
                    void startRepair(game.iconName);
                  }}
                  className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs text-zinc-200 transition hover:bg-white/12"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>校验并修复游戏</span>
                </button>
                <button
                  type="button"
                  onClick={() => void clearCache(game.iconName)}
                  className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs text-zinc-200 transition hover:bg-white/12"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>清理下载缓存</span>
                </button>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              void removeGame(game.iconName);
              closeModal();
            }}
            className="rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2 text-xs text-red-300 transition hover:bg-red-500/20"
          >
            从侧栏移除该渠道
          </button>
        </div>
      </div>
    </ModalShell>
  );
}

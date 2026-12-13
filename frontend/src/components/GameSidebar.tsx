import { useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { LayoutGrid, Trash2 } from 'lucide-react';
import { FrostLayer } from './StageFrost';
import { isWebView2, rpc } from '../bridge/client';
import { useLauncherStore } from '../store/useLauncherStore';
import { getChannelShortTag } from '../utils/format';
import { TalosPlanetIcon } from './TalosPlanetIcon';

export function GameSidebar() {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const statuses = useLauncherStore((s) => s.statuses);
  const settings = useLauncherStore((s) => s.settings);
  const windowState = useLauncherStore((s) => s.windowState);
  const selectGame = useLauncherStore((s) => s.selectGame);
  const openModal = useLauncherStore((s) => s.openModal);
  const covered = useLauncherStore((s) => Boolean(s.modal));
  const removeGame = useLauncherStore((s) => s.removeGame);

  const [contextMenu, setContextMenu] = useState<{
    iconName: string;
    x: number;
    y: number;
  } | null>(null);

  // The menu is portaled outside the inert surface. Also dismiss it on tray commands.
  useLayoutEffect(() => {
    if (covered) setContextMenu(null);
  }, [covered]);

  return (
    <>
      {/* Left Independent Island: rounded-[16px] wrapper owns backdrop so modal blur stays crisp */}
      <aside className="relative z-20 flex h-full w-[94px] shrink-0 flex-col items-center py-4">
        {/* Top Talos planet emblem (drag handle) */}
        <div
          className="relative flex w-full cursor-default items-center justify-center pb-2"
          title={`TalosLauncher v${settings?.appVersion || __TALOS_VERSION__}${windowState.isElevated ? ' (管理员)' : ''}`}
          onMouseDown={(e) => {
            if (e.button === 0) void rpc('window.startDrag');
          }}
        >
          <div data-testid="sidebar-planet-icon" className="h-12 w-12">
            <TalosPlanetIcon className="h-12 w-12 text-white drop-shadow" />
          </div>
          {windowState.isElevated && (
            <span
              className="absolute right-4 top-0 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]"
              title="管理员权限运行中"
            />
          )}
        </div>

        {/* Center Channel Switcher (reordered solely inside AddGameModal) */}
        <div className="flex w-full flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-2 py-2">
          {games.map((game) => {
            const active = game.iconName === selectedIconName;
            const st = statuses[game.iconName];
            const isRunning = st?.isRunning || st?.state === 'running';
            const hasUpdate = st?.hasUpdate && !isRunning;
            const tag = getChannelShortTag(game.channel);

            return (
              <div
                key={game.iconName}
                className="relative flex w-full justify-center"
              >
                <button
                  type="button"
                  draggable={false}
                  onClick={() => void selectGame(game.iconName)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({
                      iconName: game.iconName,
                      x: e.clientX,
                      y: e.clientY,
                    });
                  }}
                  title={game.displayName}
                  className={`group relative flex h-[60px] w-[60px] select-none flex-col items-center justify-center rounded-[14px] transition-all ${
                    active
                      ? 'bg-white/20 shadow-lg'
                      : 'bg-white/[0.08] hover:bg-white/16'
                  }`}
                  style={
                    active
                      ? { boxShadow: `0 0 0 2px var(--accent), 0 6px 18px rgba(0,0,0,0.28)` }
                      : undefined
                  }
                >
                  {game.iconUrl ? (
                    <img
                      src={game.iconUrl}
                      alt={game.displayName}
                      draggable={false}
                      className={`h-[50px] w-[50px] select-none object-contain transition-transform duration-200 group-hover:scale-105 ${
                        game.roundIconCorners ? 'rounded-[10px]' : 'rounded-[8px]'
                      }`}
                    />
                  ) : (
                    <div className="flex h-[50px] w-[50px] items-center justify-center rounded-[10px] bg-white/15 text-sm font-bold text-white">
                      {game.family === 'Endfield' ? 'EF' : 'AK'}
                    </div>
                  )}

                  {/* Channel micro-tag */}
                  <span
                    className={`absolute -bottom-1 right-0 rounded-full px-1.5 py-px font-mono-tech text-[10px] font-bold leading-none shadow ${
                      active ? 'text-black' : 'bg-[#22232A]/95 text-zinc-200'
                    }`}
                    style={
                      active
                        ? { backgroundColor: 'var(--accent)', color: 'var(--accent-fg)' }
                        : undefined
                    }
                  >
                    {tag}
                  </span>

                  {/* Status indicator dot */}
                  {isRunning && (
                    <span
                      className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]"
                      title="运行中"
                    />
                  )}
                  {!isRunning && hasUpdate && (
                    <span
                      className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full shadow"
                      style={{ backgroundColor: 'var(--accent)' }}
                      title="有可用更新"
                    />
                  )}
                </button>
              </div>
            );
          })}
        </div>

        {/* Bottom 4-square channel grid button */}
        <div className="flex w-full justify-center pt-2">
          <button
            type="button"
            data-testid="sidebar-manage-games"
            onClick={() => openModal('addGame')}
            className="flex h-12 w-12 items-center justify-center rounded-[12px] text-zinc-300 transition hover:bg-white/14 hover:text-white"
            title="管理 / 排序游戏区服"
          >
            <LayoutGrid className="h-6 w-6" />
          </button>
        </div>
      </aside>

      {/* Borderless context menu anchored cleanly inside Main Stage Island to avoid permanent WPF clip seam */}
      {contextMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[180]"
            onClick={() => setContextMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setContextMenu(null);
            }}
          >
            <div
              data-testid="sidebar-context-menu"
              className="fixed min-w-[152px] rounded-[14px] border border-white/10 hg-popover p-1.5"
              style={{
                left: isWebView2() ? 122 : 134,
                top: Math.min(Math.max(contextMenu.y, 20), 560),
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <FrostLayer />
              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  openModal('addGame');
                }}
                className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-zinc-200 transition hover:bg-white/10"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>管理 / 排序区服</span>
              </button>
              <div className="my-1 h-px bg-white/10" />
              <button
                type="button"
                onClick={() => {
                  void removeGame(contextMenu.iconName);
                  setContextMenu(null);
                }}
                className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-red-300 transition hover:bg-red-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>从侧栏移除</span>
              </button>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

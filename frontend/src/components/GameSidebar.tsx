import { useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useLauncherStore } from '../store/useLauncherStore';
import { getChannelShortTag } from '../utils/format';

export function GameSidebar() {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const statuses = useLauncherStore((s) => s.statuses);
  const selectGame = useLauncherStore((s) => s.selectGame);
  const openModal = useLauncherStore((s) => s.openModal);
  const removeGame = useLauncherStore((s) => s.removeGame);
  const reorderGames = useLauncherStore((s) => s.reorderGames);

  const [contextMenu, setContextMenu] = useState<{
    iconName: string;
    x: number;
    y: number;
    index: number;
  } | null>(null);

  const moveGame = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= games.length) return;
    const copy = [...games];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    void reorderGames(copy.map((g) => g.iconName));
    setContextMenu(null);
  };

  return (
    <>
      <aside className="relative z-20 flex h-full w-[82px] shrink-0 flex-col items-center border-r border-white/10 bg-[#0B0E15]/80 py-3 backdrop-blur-md">
        <div className="flex w-full flex-1 flex-col items-center gap-2.5 overflow-y-auto px-2 py-1">
          {games.map((game, index) => {
            const active = game.iconName === selectedIconName;
            const st = statuses[game.iconName];
            const isRunning = st?.isRunning || st?.state === 'running';
            const hasUpdate = st?.hasUpdate && !isRunning;
            const tag = getChannelShortTag(game.channel);

            return (
              <div key={game.iconName} className="relative flex w-full justify-center">
                {active && (
                  <motion.div
                    layoutId="sidebarActiveRail"
                    className="absolute -left-2 top-2 bottom-2 w-[3px] rounded-r"
                    style={{ backgroundColor: 'var(--accent)' }}
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  />
                )}

                <button
                  type="button"
                  onClick={() => void selectGame(game.iconName)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({
                      iconName: game.iconName,
                      x: e.clientX,
                      y: e.clientY,
                      index,
                    });
                  }}
                  title={game.displayName}
                  className={`group relative flex h-14 w-14 flex-col items-center justify-center rounded-xl border transition-all ${
                    active
                      ? 'border-white/25 bg-white/12 shadow-[0_0_20px_rgba(0,0,0,0.45)]'
                      : 'border-white/5 bg-white/[0.03] hover:border-white/18 hover:bg-white/8'
                  }`}
                >
                  {game.iconUrl ? (
                    <img
                      src={game.iconUrl}
                      alt={game.displayName}
                      className={`h-9 w-9 object-contain transition-transform duration-200 group-hover:scale-105 ${
                        game.roundIconCorners ? 'rounded-lg' : 'rounded-sm'
                      }`}
                    />
                  ) : (
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-800 text-xs font-bold text-zinc-200">
                      {game.family === 'Endfield' ? 'EF' : 'AK'}
                    </div>
                  )}

                  {/* Channel micro-tag */}
                  <span
                    className={`absolute -bottom-1 right-0.5 rounded px-1 py-px font-mono-tech text-[9px] font-semibold leading-none shadow ${
                      active
                        ? 'text-black'
                        : 'border border-white/15 bg-[#121620] text-zinc-300'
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
                      className="absolute right-1 top-1 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]"
                      title="运行中"
                    />
                  )}
                  {!isRunning && hasUpdate && (
                    <span
                      className="absolute right-1 top-1 h-2 w-2 rounded-full shadow"
                      style={{ backgroundColor: 'var(--accent)' }}
                      title="有可用更新"
                    />
                  )}
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-2 w-full px-3 pt-2 border-t border-white/10 flex justify-center">
          <button
            type="button"
            onClick={() => openModal('addGame')}
            className="flex h-11 w-11 items-center justify-center rounded-xl border border-dashed border-white/20 bg-white/[0.03] text-zinc-300 transition hover:border-white/40 hover:bg-white/10 hover:text-white"
            title="添加 / 管理游戏渠道"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>
      </aside>

      {/* Context menu for sidebar game item */}
      {contextMenu && (
        <div
          className="fixed inset-0 z-50"
          onClick={() => setContextMenu(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setContextMenu(null);
          }}
        >
          <div
            className="fixed min-w-[152px] rounded-lg border border-white/15 bg-[#111520]/95 p-1.5 shadow-2xl backdrop-blur-xl"
            style={{ left: contextMenu.x + 4, top: contextMenu.y + 4 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              disabled={contextMenu.index === 0}
              onClick={() => moveGame(contextMenu.index, -1)}
              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-zinc-200 transition hover:bg-white/10 disabled:opacity-35"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              <span>上移</span>
            </button>
            <button
              type="button"
              disabled={contextMenu.index >= games.length - 1}
              onClick={() => moveGame(contextMenu.index, 1)}
              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-zinc-200 transition hover:bg-white/10 disabled:opacity-35"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              <span>下移</span>
            </button>
            <div className="my-1 h-px bg-white/10" />
            <button
              type="button"
              onClick={() => {
                void removeGame(contextMenu.iconName);
                setContextMenu(null);
              }}
              className="flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left text-xs text-red-400 transition hover:bg-red-500/15"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>从侧栏移除</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}

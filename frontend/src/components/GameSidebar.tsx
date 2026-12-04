import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDown, ArrowUp, LayoutGrid, Trash2 } from 'lucide-react';
import { isWebView2, rpc } from '../bridge/client';
import { useLauncherStore } from '../store/useLauncherStore';
import { getChannelShortTag } from '../utils/format';
import { TalosPlanetIcon } from './TalosPlanetIcon';

interface SidebarDragSession {
  iconName: string;
  displayName: string;
  iconUrl: string;
  round: boolean;
  family: string;
  channel: string;
  pointerId: number;
  captureTarget: HTMLButtonElement;
  startX: number;
  startY: number;
  y: number;
  active: boolean;
}

export function GameSidebar() {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const statuses = useLauncherStore((s) => s.statuses);
  const settings = useLauncherStore((s) => s.settings);
  const windowState = useLauncherStore((s) => s.windowState);
  const selectGame = useLauncherStore((s) => s.selectGame);
  const openModal = useLauncherStore((s) => s.openModal);
  const removeGame = useLauncherStore((s) => s.removeGame);
  const reorderGames = useLauncherStore((s) => s.reorderGames);

  const [drag, setDrag] = useState<SidebarDragSession | null>(null);
  const [insertSlot, setInsertSlot] = useState<number | null>(null);

  const [contextMenu, setContextMenu] = useState<{
    iconName: string;
    x: number;
    y: number;
    index: number;
  } | null>(null);

  const sidebarRef = useRef<HTMLElement>(null);
  const itemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dragRef = useRef<SidebarDragSession | null>(null);
  const gamesRef = useRef(games);
  gamesRef.current = games;
  const suppressNextClickRef = useRef(false);

  const computeInsertSlot = (clientY: number) => {
    const list = gamesRef.current;
    let slot = list.length;
    for (let i = 0; i < list.length; i++) {
      const el = itemRefs.current[list[i].iconName];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      if (clientY < rect.top + rect.height / 2) {
        slot = i;
        break;
      }
    }
    return slot;
  };

  useEffect(() => {
    const clearDrag = () => {
      const cur = dragRef.current;
      if (!cur) return;
      dragRef.current = null;
      if (cur.captureTarget.hasPointerCapture(cur.pointerId)) {
        cur.captureTarget.releasePointerCapture(cur.pointerId);
      }
      setDrag(null);
      setInsertSlot(null);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (cur?.pointerId !== e.pointerId) return;

      const movedEnough =
        cur.active || Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY) >= 5;

      const updated: SidebarDragSession = {
        ...cur,
        y: e.clientY,
        active: movedEnough,
      };
      dragRef.current = updated;

      if (!movedEnough) return;

      setDrag(updated);
      setInsertSlot(computeInsertSlot(e.clientY));
    };

    const handlePointerUp = async (e: PointerEvent) => {
      const cur = dragRef.current;
      if (cur?.pointerId !== e.pointerId) return;
      clearDrag();

      if (!cur.active) return;

      suppressNextClickRef.current = true;
      window.setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 60);

      const list = gamesRef.current;
      const slot = computeInsertSlot(e.clientY);
      const fromIdx = list.findIndex((g) => g.iconName === cur.iconName);
      if (fromIdx < 0) return;

      let targetIdx = slot;
      if (fromIdx < targetIdx) targetIdx -= 1;
      targetIdx = Math.max(0, Math.min(list.length - 1, targetIdx));
      if (targetIdx !== fromIdx) {
        const copy = [...list];
        const [moved] = copy.splice(fromIdx, 1);
        copy.splice(targetIdx, 0, moved);
        await reorderGames(copy.map((g) => g.iconName));
      }
    };

    const handlePointerCancel = (e: PointerEvent) => {
      if (dragRef.current?.pointerId === e.pointerId) clearDrag();
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);
    window.addEventListener('lostpointercapture', handlePointerCancel);
    window.addEventListener('blur', clearDrag);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('lostpointercapture', handlePointerCancel);
      window.removeEventListener('blur', clearDrag);
      clearDrag();
    };
  }, [reorderGames]);

  const moveGame = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= games.length) return;
    const copy = [...games];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    void reorderGames(copy.map((g) => g.iconName));
    setContextMenu(null);
  };

  const dragBounds = drag?.active ? sidebarRef.current?.getBoundingClientRect() : undefined;

  return (
    <>
      {/* Left Independent Island: rounded-[16px] matching 28px outer - 12px padding concentric geometry */}
      <aside ref={sidebarRef} className="relative z-20 flex h-full w-[94px] shrink-0 flex-col items-center rounded-[16px] bg-[#18171A]/92 py-4 shadow-[0_4px_20px_rgba(0,0,0,0.24)] backdrop-blur-xl">
        {/* Top Talos planet emblem (drag handle) */}
        <div
          className="relative flex w-full cursor-default items-center justify-center pb-2"
          title={`TalosLauncher v${settings?.appVersion ?? '0.2.1'}${windowState.isElevated ? ' (管理员)' : ''}`}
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

        {/* Center Draggable Game Icons */}
        <div className="flex w-full flex-1 flex-col items-center justify-center gap-3 overflow-y-auto px-2 py-2">
          {games.map((game, index) => {
            const active = game.iconName === selectedIconName;
            const st = statuses[game.iconName];
            const isRunning = st?.isRunning || st?.state === 'running';
            const hasUpdate = st?.hasUpdate && !isRunning;
            const tag = getChannelShortTag(game.channel);
            const isDraggingThis = Boolean(drag?.active && drag.iconName === game.iconName);
            const showBefore = Boolean(drag?.active && insertSlot === index);

            return (
              <div
                key={game.iconName}
                ref={(el) => {
                  itemRefs.current[game.iconName] = el;
                }}
                className="relative flex w-full justify-center"
              >
                {showBefore && (
                  <div
                    className="pointer-events-none absolute -top-1.5 inset-x-2 h-[2px] rounded-full"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                )}

                <button
                  type="button"
                  draggable={false}
                  onPointerDown={(e) => {
                    if (e.button !== 0 || dragRef.current) return;
                    if (e.isTrusted) e.currentTarget.setPointerCapture(e.pointerId);
                    dragRef.current = {
                      iconName: game.iconName,
                      displayName: game.displayName,
                      iconUrl: game.iconUrl,
                      round: game.roundIconCorners,
                      family: game.family,
                      channel: game.channel,
                      pointerId: e.pointerId,
                      captureTarget: e.currentTarget,
                      startX: e.clientX,
                      startY: e.clientY,
                      y: e.clientY,
                      active: false,
                    };
                  }}
                  onClick={() => {
                    if (suppressNextClickRef.current) return;
                    void selectGame(game.iconName);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    setContextMenu({
                      iconName: game.iconName,
                      x: e.clientX,
                      y: e.clientY,
                      index,
                    });
                  }}
                  title={`${game.displayName}（可拖拽或右键调整顺序）`}
                  className={`group relative flex h-[60px] w-[60px] select-none touch-none flex-col items-center justify-center rounded-[14px] transition-all ${
                    active
                      ? 'bg-white/20 shadow-lg'
                      : 'bg-white/[0.08] hover:bg-white/16'
                  } ${isDraggingThis ? 'cursor-grabbing opacity-45 scale-95' : ''}`}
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

          {drag?.active && insertSlot === games.length && (
            <div
              className="h-[2px] w-10 rounded-full"
              style={{ backgroundColor: 'var(--accent)' }}
            />
          )}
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

      {/* Clamp the ghost, while insertion uses the original pointer coordinates. */}
      {drag?.active &&
        dragBounds &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            data-testid="sidebar-drag-ghost"
            className="pointer-events-none fixed z-[200] flex h-[60px] w-[60px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[14px] bg-[#1F2129]/95 shadow-2xl ring-2 ring-[var(--accent)]"
            style={{
              left: dragBounds.left + dragBounds.width / 2,
              top: Math.min(Math.max(drag.y, dragBounds.top + 32), dragBounds.bottom - 32),
            }}
          >
            {drag.iconUrl ? (
              <img
                src={drag.iconUrl}
                alt={drag.displayName}
                className={`h-[50px] w-[50px] object-contain ${
                  drag.round ? 'rounded-[10px]' : 'rounded-[8px]'
                }`}
              />
            ) : (
              <span className="text-sm font-bold text-white">
                {drag.family === 'Endfield' ? 'EF' : 'AK'}
              </span>
            )}
          </div>,
          document.body,
        )}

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
              className="fixed min-w-[152px] rounded-[14px] border border-white/10 bg-[#1D1E24]/95 p-1.5 shadow-2xl backdrop-blur-xl"
              style={{
                left: isWebView2() ? 122 : 134,
                top: Math.min(Math.max(contextMenu.y, 20), 560),
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                disabled={contextMenu.index === 0}
                onClick={() => moveGame(contextMenu.index, -1)}
                className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-zinc-200 transition hover:bg-white/10 disabled:opacity-35"
              >
                <ArrowUp className="h-3.5 w-3.5" />
                <span>上移</span>
              </button>
              <button
                type="button"
                disabled={contextMenu.index >= games.length - 1}
                onClick={() => moveGame(contextMenu.index, 1)}
                className="flex w-full items-center gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs text-zinc-200 transition hover:bg-white/10 disabled:opacity-35"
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

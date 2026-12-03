import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { isWebView2 } from '../../bridge/client';
import { useLauncherStore } from '../../store/useLauncherStore';
import { getChannelShortTag } from '../../utils/format';
import { ModalShell } from './ModalShell';

interface PointerDragSession {
  source: 'left' | 'right';
  iconName: string;
  displayName: string;
  iconUrl: string;
  round: boolean;
  family: string;
  channel: string;
  pointerId: number;
  captureTarget: HTMLElement;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
}

export function AddGameModal() {
  const games = useLauncherStore((s) => s.games);
  const channels = useLauncherStore((s) => s.channels);
  const addGame = useLauncherStore((s) => s.addGame);
  const removeGame = useLauncherStore((s) => s.removeGame);
  const reorderGames = useLauncherStore((s) => s.reorderGames);
  const closeModal = useLauncherStore((s) => s.closeModal);

  const [drag, setDrag] = useState<PointerDragSession | null>(null);
  const [insertSlot, setInsertSlot] = useState<number | null>(null);
  const [overLeftDock, setOverLeftDock] = useState(false);

  const leftDockRef = useRef<HTMLDivElement | null>(null);
  const leftItemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dragRef = useRef<PointerDragSession | null>(null);
  const gamesRef = useRef(games);
  gamesRef.current = games;

  const endfieldChannels = channels.filter((c) => c.family === 'Endfield');
  const arknightsChannels = channels.filter((c) => c.family === 'Arknights');
  const useNativeAssets = isWebView2();

  const evaluateDropZone = (clientX: number, clientY: number) => {
    const dockEl = leftDockRef.current;
    if (!dockEl) return { inDock: false, slot: null as number | null };

    const rect = dockEl.getBoundingClientRect();
    const inDock =
      clientX >= rect.left - 16 &&
      clientX <= rect.right + 16 &&
      clientY >= rect.top - 12 &&
      clientY <= rect.bottom + 12;

    if (!inDock) {
      return { inDock: false, slot: null as number | null };
    }

    const currentGames = gamesRef.current;
    let slot = currentGames.length;
    for (let i = 0; i < currentGames.length; i++) {
      const el = leftItemRefs.current[currentGames[i].iconName];
      if (!el) continue;
      const itemRect = el.getBoundingClientRect();
      if (clientY < itemRect.top + itemRect.height / 2) {
        slot = i;
        break;
      }
    }

    return { inDock: true, slot };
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
      setOverLeftDock(false);
      setInsertSlot(null);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const cur = dragRef.current;
      if (cur?.pointerId !== e.pointerId) return;

      const movedEnough =
        cur.active || Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY) >= 5;

      const updated: PointerDragSession = {
        ...cur,
        x: e.clientX,
        y: e.clientY,
        active: movedEnough,
      };
      dragRef.current = updated;

      if (!movedEnough) return;

      setDrag(updated);
      const { inDock, slot } = evaluateDropZone(e.clientX, e.clientY);
      setOverLeftDock(inDock);
      setInsertSlot(slot);
    };

    const finishDrag = async (e: PointerEvent) => {
      const cur = dragRef.current;
      if (cur?.pointerId !== e.pointerId) return;
      clearDrag();

      if (!cur.active) return;

      const { inDock, slot } = evaluateDropZone(e.clientX, e.clientY);
      const currentGames = gamesRef.current;

      if (cur.source === 'left') {
        if (!inDock) {
          await removeGame(cur.iconName);
          return;
        }

        const fromIdx = currentGames.findIndex((g) => g.iconName === cur.iconName);
        if (fromIdx < 0 || slot === null) return;

        let targetIdx = slot;
        if (fromIdx < targetIdx) targetIdx -= 1;
        targetIdx = Math.max(0, Math.min(currentGames.length - 1, targetIdx));
        if (targetIdx !== fromIdx) {
          const copy = [...currentGames];
          const [moved] = copy.splice(fromIdx, 1);
          copy.splice(targetIdx, 0, moved);
          await reorderGames(copy.map((g) => g.iconName));
        }
        return;
      }

      // Source === 'right': add at dropped slot when released over the left icon dock
      if (!inDock || slot === null) return;

      if (!currentGames.some((g) => g.iconName === cur.iconName)) {
        await addGame(cur.iconName);
      }

      const latest = useLauncherStore.getState().games;
      const ordered = latest.map((g) => g.iconName).filter((id) => id !== cur.iconName);
      const clampedSlot = Math.max(0, Math.min(ordered.length, slot));
      ordered.splice(clampedSlot, 0, cur.iconName);
      await reorderGames(ordered);
    };

    const handlePointerCancel = (e: PointerEvent) => {
      if (dragRef.current?.pointerId === e.pointerId) clearDrag();
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', handlePointerCancel);
    window.addEventListener('lostpointercapture', handlePointerCancel);
    window.addEventListener('blur', clearDrag);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', handlePointerCancel);
      window.removeEventListener('lostpointercapture', handlePointerCancel);
      window.removeEventListener('blur', clearDrag);
      clearDrag();
    };
  }, [addGame, removeGame, reorderGames]);

  const startPointerDrag = (
    e: React.PointerEvent<HTMLElement>,
    session: Omit<PointerDragSession, 'pointerId' | 'captureTarget' | 'startX' | 'startY' | 'x' | 'y' | 'active'>,
  ) => {
    if (e.button !== 0 || dragRef.current) return;
    if ((e.target as HTMLElement)?.closest('[data-no-drag="true"]')) return;

    e.preventDefault();
    if (e.isTrusted) e.currentTarget.setPointerCapture(e.pointerId);
    const initial: PointerDragSession = {
      ...session,
      pointerId: e.pointerId,
      captureTarget: e.currentTarget,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      active: false,
    };
    dragRef.current = initial;
  };

  const resetCanonicalOrder = () => {
    const canonicalIdx = new Map(channels.map((ch, idx) => [ch.iconName, idx]));
    const sorted = [...games].sort(
      (a, b) => (canonicalIdx.get(a.iconName) ?? 999) - (canonicalIdx.get(b.iconName) ?? 999),
    );
    void reorderGames(sorted.map((g) => g.iconName));
  };

  const isDraggingActive = Boolean(drag?.active);
  const isRemovingFromLeft = Boolean(drag?.active && drag.source === 'left' && !overLeftDock);

  const renderGroup = (label: string, list: typeof channels) => {
    if (list.length === 0) return null;
    return (
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center gap-2">
          <span
            className="h-3 w-1 rounded-full"
            style={{ backgroundColor: 'var(--accent)' }}
          />
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
            {label}
          </h3>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {list.map((ch) => {
            const canDragRight = !ch.isConfigured;
            const isBeingDragged =
              isDraggingActive && drag?.source === 'right' && drag.iconName === ch.iconName;

            return (
              <div
                key={ch.iconName}
                data-testid={`channel-card-${ch.iconName}`}
                onPointerDown={(e) => {
                  if (!canDragRight) return;
                  startPointerDrag(e, {
                    source: 'right',
                    iconName: ch.iconName,
                    displayName: ch.labelZh,
                    iconUrl: ch.iconUrl,
                    round: ch.roundIconCorners,
                    family: ch.family,
                    channel: ch.channel,
                  });
                }}
                className={`select-none touch-none flex items-center gap-3 rounded-[12px] p-3 transition ${
                  ch.isConfigured
                    ? 'bg-white/[0.08]'
                    : 'cursor-grab bg-white/[0.035] hover:bg-white/[0.07] active:cursor-grabbing'
                } ${isBeingDragged ? 'scale-[0.98] opacity-45' : ''}`}
                title={canDragRight ? '拖拽至左侧图标列添加，或点击右侧添加按钮' : '已在左侧栏展示'}
              >
                <ChannelThumb
                  iconUrl={useNativeAssets ? ch.iconUrl : ''}
                  alt={ch.labelZh}
                  tag={ch.family === 'Endfield' ? 'EF' : 'AK'}
                  round={ch.roundIconCorners}
                />

                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-semibold text-white">
                    {ch.labelZh}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                    <span className="rounded-[6px] bg-white/10 px-1.5 py-0.5 font-mono-tech text-zinc-200">
                      {ch.channelLabel}
                    </span>
                    <span>{ch.supportsGameManagement ? '支持下载/更新' : '本地切换启动'}</span>
                  </div>
                </div>

                {ch.isConfigured ? (
                  <button
                    type="button"
                    data-no-drag="true"
                    onClick={() => void removeGame(ch.iconName)}
                    className="flex shrink-0 items-center gap-1 rounded-[8px] bg-emerald-500/20 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-red-500/20 hover:text-red-300"
                    title="点击从左侧移除"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>已添加</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-no-drag="true"
                    onClick={() => void addGame(ch.iconName)}
                    className="flex shrink-0 items-center gap-1 rounded-[8px] px-3 py-1.5 text-xs font-semibold transition hover:brightness-110"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-fg)',
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>添加</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <ModalShell
      title="添加与排序游戏渠道"
      subtitle="左侧图标栏可拖拽排序或拖离移除；右侧未添加渠道可直接拖入左侧图标栏"
      widthClass="w-[840px]"
      onClose={closeModal}
    >
      <div className="flex min-h-[420px] gap-4">
        {/* Left Compact Icon-Only Vertical Dock (no text rows) */}
        <section className="flex w-[92px] shrink-0 flex-col items-center gap-2.5">
          <div className="flex w-full items-center justify-between px-1.5">
            <span
              className="rounded-full bg-white/10 px-2 py-0.5 font-mono-tech text-[11px] font-bold text-zinc-200"
              title={`已添加 ${games.length} 个渠道`}
            >
              {games.length}
            </span>
            <button
              type="button"
              onClick={resetCanonicalOrder}
              disabled={games.length <= 1}
              className="flex h-6 w-6 items-center justify-center rounded-[7px] bg-white/[0.08] text-zinc-300 transition hover:bg-white/16 hover:text-white disabled:opacity-30"
              title="按官方默认顺位重排"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>

          <div
            ref={leftDockRef}
            data-testid="addgame-left-dock"
            className={`relative flex w-full flex-1 flex-col items-center gap-2.5 overflow-y-auto rounded-[16px] p-2.5 transition ${
              overLeftDock && isDraggingActive
                ? 'bg-white/[0.11] ring-2 ring-[var(--accent)]'
                : 'bg-white/[0.05]'
            }`}
          >
            {games.length === 0 ? (
              <div className="flex flex-1 items-center justify-center rounded-[12px] border border-dashed border-white/15 p-1.5">
                <Plus className="h-5 w-5 text-zinc-500" />
              </div>
            ) : (
              <>
                {games.map((g, idx) => {
                  const isDraggingThis =
                    isDraggingActive && drag?.source === 'left' && drag.iconName === g.iconName;
                  const showBefore = isDraggingActive && overLeftDock && insertSlot === idx;
                  const shortTag = getChannelShortTag(g.channel);

                  return (
                    <div
                      key={g.iconName}
                      ref={(el) => {
                        leftItemRefs.current[g.iconName] = el;
                      }}
                      data-testid={`dock-item-${g.iconName}`}
                      onPointerDown={(e) =>
                        startPointerDrag(e, {
                          source: 'left',
                          iconName: g.iconName,
                          displayName: g.displayName,
                          iconUrl: g.iconUrl,
                          round: g.roundIconCorners,
                          family: g.family,
                          channel: g.channel,
                        })
                      }
                      title={`${g.displayName}（上下拖拽排序，拖出移除）`}
                      className={`group relative flex h-[52px] w-[52px] shrink-0 cursor-grab select-none touch-none items-center justify-center rounded-[13px] bg-white/[0.09] transition hover:bg-white/[0.16] active:cursor-grabbing ${
                        isDraggingThis ? 'scale-90 opacity-35' : ''
                      }`}
                    >
                      {showBefore && (
                        <div
                          className="pointer-events-none absolute -top-1.5 inset-x-0 h-[3px] rounded-full shadow"
                          style={{ backgroundColor: 'var(--accent)' }}
                        />
                      )}

                      <ChannelThumb
                        iconUrl={useNativeAssets ? g.iconUrl : ''}
                        alt={g.displayName}
                        tag={g.family === 'Endfield' ? 'EF' : 'AK'}
                        round={g.roundIconCorners}
                        size="dock"
                      />

                      {/* Tiny corner badge mirroring GameSidebar */}
                      <span className="pointer-events-none absolute -bottom-1 right-0 rounded-full bg-[#1D1E24]/95 px-1.5 py-px font-mono-tech text-[10px] font-bold leading-none text-zinc-200 shadow">
                        {shortTag}
                      </span>

                      <button
                        type="button"
                        data-no-drag="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          void removeGame(g.iconName);
                        }}
                        title="移除此区服"
                        className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-zinc-900/90 text-zinc-300 opacity-0 shadow transition hover:bg-red-500 hover:text-white group-hover:opacity-100"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  );
                })}

                {isDraggingActive && overLeftDock && insertSlot === games.length && (
                  <div
                    className="h-[3px] w-[52px] shrink-0 rounded-full shadow"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                )}
              </>
            )}
          </div>
        </section>

        {/* Right Available Channels Column (drag target for left->away removal) */}
        <section
          className={`flex min-w-0 flex-1 flex-col gap-5 rounded-[14px] p-1 transition ${
            isRemovingFromLeft ? 'bg-red-500/12 ring-2 ring-red-400/70' : ''
          }`}
        >
          {isDraggingActive && drag?.source === 'left' && (
            <div
              className={`flex items-center justify-center gap-2 rounded-[10px] px-3 py-2 text-xs font-medium transition ${
                isRemovingFromLeft
                  ? 'bg-red-500/25 text-red-100'
                  : 'bg-white/[0.06] text-zinc-300'
              }`}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>
                {isRemovingFromLeft
                  ? '松开即可从左侧栏移除'
                  : '在左侧栏内移动排序，或拖离左侧栏松开以移除'}
              </span>
            </div>
          )}

          {renderGroup('明日方舟：终末地 (Arknights: Endfield)', endfieldChannels)}
          {renderGroup('明日方舟 (Arknights)', arknightsChannels)}
        </section>
      </div>

      {/* Floating pointer drag preview ghost portaled to document.body and visually clamped inside Main Stage Island */}
      {drag?.active &&
        typeof document !== 'undefined' &&
        (() => {
          const minX = useNativeAssets ? 146 : 158;
          const maxX = useNativeAssets ? 1238 : 1250;
          const minY = useNativeAssets ? 42 : 54;
          const maxY = useNativeAssets
            ? isRemovingFromLeft
              ? 674
              : 698
            : isRemovingFromLeft
              ? 686
              : 710;
          const ghostX = Math.min(Math.max(drag.x, minX), maxX);
          const ghostY = Math.min(Math.max(drag.y, minY), maxY);

          return createPortal(
            <div
              data-testid="addgame-drag-ghost"
              className={`pointer-events-none fixed z-[200] flex h-[56px] w-[56px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[14px] bg-[#1F2129]/95 shadow-[0_14px_32px_rgba(0,0,0,0.55)] backdrop-blur-md ring-2 ${
                isRemovingFromLeft ? 'ring-red-400' : 'ring-[var(--accent)]'
              }`}
              style={{
                left: ghostX,
                top: ghostY,
              }}
            >
              <ChannelThumb
                iconUrl={useNativeAssets ? drag.iconUrl : ''}
                alt={drag.displayName}
                tag={drag.family === 'Endfield' ? 'EF' : 'AK'}
                round={drag.round}
                size="dock"
              />
              <span className="absolute -bottom-1 right-0 rounded-full bg-[#1D1E24] px-1.5 py-px font-mono-tech text-[10px] font-bold text-white shadow">
                {getChannelShortTag(drag.channel)}
              </span>
              {isRemovingFromLeft && (
                <div className="absolute left-1/2 top-full mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-red-500 px-2 py-0.5 text-center text-[10px] font-semibold text-white shadow">
                  松开移除
                </div>
              )}
            </div>,
            document.body,
          );
        })()}
    </ModalShell>
  );
}

function ChannelThumb({
  iconUrl,
  alt,
  tag,
  round,
  size = 'card',
}: {
  iconUrl: string;
  alt: string;
  tag: string;
  round: boolean;
  size?: 'card' | 'dock';
}) {
  const [failed, setFailed] = useState(false);
  const dimClass = size === 'dock' ? 'h-[42px] w-[42px]' : 'h-10 w-10';

  if (iconUrl && !failed) {
    return (
      <img
        src={iconUrl}
        alt={alt}
        draggable={false}
        onError={() => setFailed(true)}
        className={`${dimClass} shrink-0 object-contain select-none ${
          round ? 'rounded-[10px]' : 'rounded-[6px]'
        }`}
      />
    );
  }

  return (
    <div
      className={`${dimClass} flex shrink-0 items-center justify-center rounded-[8px] bg-white/12 font-mono-tech text-xs font-bold text-white select-none`}
    >
      {tag}
    </div>
  );
}

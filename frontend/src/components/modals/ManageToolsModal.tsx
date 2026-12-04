import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { isWebView2, rpc } from '../../bridge/client';
import type { ToolLinkDto } from '../../bridge/types';
import { useLauncherStore } from '../../store/useLauncherStore';
import { ModalShell } from './ModalShell';

interface ToolDragSession {
  source: 'left' | 'right';
  tool: ToolLinkDto;
  pointerId: number;
  captureTarget: HTMLElement;
  startX: number;
  startY: number;
  x: number;
  y: number;
  active: boolean;
}

function extractHostname(url: string): string {
  try {
    return new URL(url.includes('://') ? url : `https://${url}`).hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}

export function ManageToolsModal() {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const toolStates = useLauncherStore((s) => s.toolStates);
  const loadToolState = useLauncherStore((s) => s.loadToolState);
  const probeToolWebsite = useLauncherStore((s) => s.probeToolWebsite);
  const importToolIcon = useLauncherStore((s) => s.importToolIcon);
  const addBuiltInTool = useLauncherStore((s) => s.addBuiltInTool);
  const addCustomTool = useLauncherStore((s) => s.addCustomTool);
  const removeTool = useLauncherStore((s) => s.removeTool);
  const reorderTools = useLauncherStore((s) => s.reorderTools);
  const refreshCustomToolIcon = useLauncherStore((s) => s.refreshCustomToolIcon);
  const resetTools = useLauncherStore((s) => s.resetTools);
  const pushToast = useLauncherStore((s) => s.pushToast);
  const closeModal = useLauncherStore((s) => s.closeModal);

  const activeGame = games.find((g) => g.iconName === selectedIconName);
  const state = toolStates[selectedIconName];
  const activeTools = state?.activeTools ?? activeGame?.tools ?? [];
  const builtInTools = state?.builtInTools ?? [];
  const customTools = state?.customTools ?? [];

  const [drag, setDrag] = useState<ToolDragSession | null>(null);
  const [insertSlot, setInsertSlot] = useState<number | null>(null);
  const [overLeftDock, setOverLeftDock] = useState(false);

  const [urlInput, setUrlInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [probing, setProbing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [localIconPath, setLocalIconPath] = useState('');
  const [preFetchedIconPath, setPreFetchedIconPath] = useState('');
  const [previewIconUrl, setPreviewIconUrl] = useState('');
  const [statusNote, setStatusNote] = useState('');

  const leftDockRef = useRef<HTMLDivElement | null>(null);
  const leftItemRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dragRef = useRef<ToolDragSession | null>(null);
  const activeToolsRef = useRef(activeTools);
  activeToolsRef.current = activeTools;
  const selectedIconRef = useRef(selectedIconName);
  selectedIconRef.current = selectedIconName;
  const probeSeqRef = useRef(0);
  const lastProbedUrlRef = useRef('');
  const localIconRef = useRef('');
  localIconRef.current = localIconPath;

  const useNativeAssets = isWebView2();

  useEffect(() => {
    if (selectedIconName) {
      void loadToolState(selectedIconName);
    }
  }, [selectedIconName, loadToolState]);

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

    const list = activeToolsRef.current;
    let slot = list.length;
    for (let i = 0; i < list.length; i++) {
      const el = leftItemRefs.current[list[i].id];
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

      const updated: ToolDragSession = {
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

      const targetChannel = selectedIconRef.current;
      if (!targetChannel) return;

      const { inDock, slot } = evaluateDropZone(e.clientX, e.clientY);
      const currentTools = activeToolsRef.current;

      if (cur.source === 'left') {
        if (!inDock) {
          await removeTool(targetChannel, cur.tool.id);
          return;
        }

        const fromIdx = currentTools.findIndex((t) => t.id === cur.tool.id);
        if (fromIdx < 0 || slot === null) return;

        let targetIdx = slot;
        if (fromIdx < targetIdx) targetIdx -= 1;
        targetIdx = Math.max(0, Math.min(currentTools.length - 1, targetIdx));
        if (targetIdx !== fromIdx) {
          const copy = [...currentTools];
          const [moved] = copy.splice(fromIdx, 1);
          copy.splice(targetIdx, 0, moved);
          await reorderTools(
            targetChannel,
            copy.map((t) => t.id),
          );
        }
        return;
      }

      if (!inDock || slot === null) return;

      if (cur.tool.builtIn) {
        await addBuiltInTool(targetChannel, cur.tool.id, slot);
      }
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
  }, [addBuiltInTool, removeTool, reorderTools]);

  const startPointerDrag = (
    e: React.PointerEvent<HTMLElement>,
    source: 'left' | 'right',
    tool: ToolLinkDto,
  ) => {
    if (e.button !== 0 || dragRef.current) return;
    if ((e.target as HTMLElement)?.closest('[data-no-drag="true"]')) return;

    e.preventDefault();
    if (e.isTrusted) e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      source,
      tool,
      pointerId: e.pointerId,
      captureTarget: e.currentTarget,
      startX: e.clientX,
      startY: e.clientY,
      x: e.clientX,
      y: e.clientY,
      active: false,
    };
  };

  const runProbe = async (rawUrl: string, force = false) => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      if (force) setStatusNote('请先输入网站地址。');
      return;
    }
    if (!force && trimmed === lastProbedUrlRef.current) return;

    const seq = ++probeSeqRef.current;
    lastProbedUrlRef.current = trimmed;
    setProbing(true);
    setStatusNote('正在识别网站图标与名称...');

    try {
      const res = await probeToolWebsite(trimmed);
      if (seq !== probeSeqRef.current) return;

      if (res.suggestedName && !nameInput.trim()) {
        setNameInput(res.suggestedName);
      }
      if (!localIconRef.current) {
        setPreFetchedIconPath(res.iconPath || '');
        setPreviewIconUrl(res.iconUrl || '');
        setStatusNote(
          res.iconUrl ? '已自动识别网站图标。' : '未检测到网站图标，添加后将显示首字图标。',
        );
      } else {
        setStatusNote('已选择本地图标；已识别并保留当前名称。');
      }
    } catch (err) {
      if (seq !== probeSeqRef.current) return;
      setStatusNote(err instanceof Error ? err.message : '网站图标识别失败');
    } finally {
      if (seq === probeSeqRef.current) {
        setProbing(false);
      }
    }
  };

  const handlePickLocalIcon = async () => {
    if (!useNativeAssets) return;
    try {
      const filePath = await rpc<string | null>('dialog.pickImageFile', {
        title: '选择自定义工具图标',
      });
      if (!filePath) return;

      const imported = await importToolIcon(filePath);
      setLocalIconPath(filePath);
      setPreFetchedIconPath('');
      setPreviewIconUrl(imported.iconUrl);
      setStatusNote('已选择本地图标。');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleClearLocalIcon = () => {
    setLocalIconPath('');
    setPreFetchedIconPath('');
    setPreviewIconUrl('');
    setStatusNote('');
    if (urlInput.trim().includes('.')) {
      void runProbe(urlInput, true);
    }
  };

  const handleAddCustomSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIconName || submitting) return;

    const url = urlInput.trim();
    const fallbackName = (() => {
      try {
        return extractHostname(url);
      } catch {
        return '';
      }
    })();
    const name = (nameInput.trim() || fallbackName).trim();

    if (!url || !name) {
      pushToast('warn', '请填写工具名称和网站地址。');
      return;
    }

    setSubmitting(true);
    try {
      await addCustomTool(selectedIconName, {
        name,
        url,
        ...(localIconPath ? { localIconPath } : {}),
        ...(!localIconPath && preFetchedIconPath ? { preFetchedIconPath } : {}),
      });
      probeSeqRef.current += 1;
      lastProbedUrlRef.current = '';
      setUrlInput('');
      setNameInput('');
      setLocalIconPath('');
      setPreFetchedIconPath('');
      setPreviewIconUrl('');
      setStatusNote('');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshCustomIcon = async (toolId: string) => {
    if (!selectedIconName || refreshingId) return;
    setRefreshingId(toolId);
    try {
      await refreshCustomToolIcon(selectedIconName, toolId);
    } finally {
      setRefreshingId(null);
    }
  };

  const isDraggingActive = Boolean(drag?.active);
  const isRemovingFromLeft = Boolean(drag?.active && drag.source === 'left' && !overLeftDock);

  return (
    <ModalShell
      title="管理与排序快捷工具"
      subtitle="左侧工具栏可拖拽排序或拖离移除；右侧可添加内置站点或自定义工具网站"
      widthClass="w-[840px]"
      onClose={closeModal}
    >
      <div className="flex min-h-[430px] gap-4">
        {/* Left Vertical Tool Dock */}
        <section className="flex w-[92px] shrink-0 flex-col items-center gap-2.5">
          <div className="flex w-full items-center justify-between px-1.5">
            <span
              className="rounded-full bg-white/10 px-2 py-0.5 font-mono-tech text-[11px] font-bold text-zinc-200"
              title={`当前显示 ${activeTools.length} 个快捷工具`}
            >
              {activeTools.length}
            </span>
            <button
              type="button"
              data-testid="tools-reset-btn"
              onClick={() => selectedIconName && void resetTools(selectedIconName)}
              disabled={!selectedIconName}
              className="flex h-6 w-6 items-center justify-center rounded-[7px] bg-white/[0.08] text-zinc-300 transition hover:bg-white/16 hover:text-white disabled:opacity-30"
              title="恢复默认工具与顺位"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>

          <div
            ref={leftDockRef}
            data-testid="tools-left-dock"
            className={`relative flex w-full flex-1 flex-col items-center gap-2.5 overflow-y-auto rounded-[16px] p-2.5 transition ${
              overLeftDock && isDraggingActive
                ? 'bg-white/[0.11] ring-2 ring-[var(--accent)]'
                : 'bg-white/[0.05]'
            }`}
          >
            {activeTools.length === 0 ? (
              <div className="flex flex-1 items-center justify-center rounded-[12px] border border-dashed border-white/15 p-1.5">
                <Plus className="h-5 w-5 text-zinc-500" />
              </div>
            ) : (
              <>
                {activeTools.map((tool, idx) => {
                  const isDraggingThis =
                    isDraggingActive && drag?.source === 'left' && drag.tool.id === tool.id;
                  const showBefore = isDraggingActive && overLeftDock && insertSlot === idx;

                  return (
                    <div
                      key={tool.id}
                      ref={(el) => {
                        leftItemRefs.current[tool.id] = el;
                      }}
                      data-testid={`tool-dock-item-${tool.id}`}
                      onPointerDown={(e) => startPointerDrag(e, 'left', tool)}
                      title={`${tool.name}（上下拖拽排序，拖出移除）`}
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

                      <ToolThumb iconUrl={tool.iconUrl} name={tool.name} size="dock" />

                      <span className="pointer-events-none absolute -bottom-1 right-0 max-w-[48px] truncate rounded-full bg-[#1D1E24]/95 px-1.5 py-px text-[9px] font-semibold leading-tight text-zinc-200 shadow">
                        {tool.name}
                      </span>

                      <button
                        type="button"
                        data-no-drag="true"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (selectedIconName) void removeTool(selectedIconName, tool.id);
                        }}
                        title="移除此工具"
                        className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-zinc-900/90 text-zinc-300 opacity-0 shadow transition hover:bg-red-500 hover:text-white group-hover:opacity-100"
                      >
                        <X className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  );
                })}

                {isDraggingActive && overLeftDock && insertSlot === activeTools.length && (
                  <div
                    className="h-[3px] w-[52px] shrink-0 rounded-full shadow"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                )}
              </>
            )}
          </div>
        </section>

        {/* Right Column: Custom Tool Form + Built-in Presets + Custom Tools List */}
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
                  ? '松开即可从右侧工具栏移除'
                  : '在左侧栏内移动排序，或拖离左侧栏松开以移除'}
              </span>
            </div>
          )}

          {/* Add Custom Tool Card (Xel Launcher inspired + auto website icon probe) */}
          <form
            onSubmit={handleAddCustomSubmit}
            className="flex flex-col gap-2.5 rounded-[12px] bg-white/[0.045] p-3.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-1 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
                <h3 className="text-xs font-bold tracking-wider text-zinc-200">
                  添加自定义网站工具
                </h3>
              </div>
              {activeGame && (
                <span className="rounded-full bg-white/[0.08] px-2 py-0.5 text-[11px] text-zinc-300">
                  当前区服：{activeGame.displayName}
                </span>
              )}
            </div>

            <div className="flex items-start gap-3">
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => void handlePickLocalIcon()}
                  disabled={!useNativeAssets}
                  title={useNativeAssets ? '点击选择本地图标图片' : '桌面端支持选择本地图标'}
                  className="relative flex h-[54px] w-[54px] items-center justify-center overflow-hidden rounded-[12px] bg-white/[0.08] transition hover:bg-white/[0.14] disabled:cursor-default disabled:hover:bg-white/[0.08]"
                >
                  <ToolThumb
                    iconUrl={previewIconUrl}
                    name={nameInput.trim() || extractHostname(urlInput.trim()) || '工具'}
                    size="preview"
                  />
                  {probing && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/55">
                      <Loader2 className="h-4 w-4 animate-spin text-white" />
                    </div>
                  )}
                </button>
                {localIconPath && (
                  <button
                    type="button"
                    onClick={handleClearLocalIcon}
                    title="清除本地图标并恢复自动识别"
                    className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-zinc-900 text-zinc-200 shadow hover:bg-red-500 hover:text-white"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    data-testid="custom-tool-url-input"
                    value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    onBlur={() => {
                      const trimmed = urlInput.trim();
                      if (!localIconPath && trimmed.includes('.')) {
                        void runProbe(trimmed);
                      }
                    }}
                    placeholder="网站地址，如 https://penguin-stats.cn/"
                    className="h-9 min-w-0 flex-1 rounded-[8px] border border-white/10 bg-black/25 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="button"
                    data-testid="probe-tool-icon-btn"
                    onClick={() => void runProbe(urlInput, true)}
                    disabled={probing || !urlInput.trim()}
                    className="flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] bg-white/[0.09] px-3 text-xs font-medium text-zinc-100 transition hover:bg-white/16 disabled:opacity-45"
                  >
                    {probing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
                    )}
                    <span>识别图标</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    data-testid="custom-tool-name-input"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="工具名称（识别成功后自动填充，可自定义）"
                    className="h-9 min-w-0 flex-1 rounded-[8px] border border-white/10 bg-black/25 px-3 text-xs text-white placeholder:text-zinc-500 focus:border-[var(--accent)] focus:outline-none"
                  />
                  {useNativeAssets && (
                    <button
                      type="button"
                      onClick={() => void handlePickLocalIcon()}
                      className="flex h-9 shrink-0 items-center gap-1.5 rounded-[8px] bg-white/[0.08] px-2.5 text-xs text-zinc-200 transition hover:bg-white/16"
                    >
                      <ImagePlus className="h-3.5 w-3.5" />
                      <span>本地图标</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    data-testid="add-custom-tool-btn"
                    disabled={submitting || !urlInput.trim()}
                    className="flex h-9 shrink-0 items-center gap-1 rounded-[8px] px-3.5 text-xs font-semibold transition hover:brightness-110 disabled:opacity-45"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--accent-fg)',
                    }}
                  >
                    {submitting ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>添加工具</span>
                  </button>
                </div>
              </div>
            </div>

            {statusNote && (
              <div data-testid="probe-status-note" className="text-[11px] text-zinc-400">
                {statusNote}
              </div>
            )}
          </form>

          {/* Built-in Presets Grid */}
          {builtInTools.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-1 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                  内置推荐网站
                </h3>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {builtInTools.map((tool) => {
                  const enabled = tool.isEnabled !== false;
                  const canDragRight = !enabled;
                  const isBeingDragged =
                    isDraggingActive && drag?.source === 'right' && drag.tool.id === tool.id;

                  return (
                    <div
                      key={tool.id}
                      data-testid={`built-in-tool-card-${tool.id}`}
                      onPointerDown={(e) => {
                        if (!canDragRight) return;
                        startPointerDrag(e, 'right', tool);
                      }}
                      className={`select-none touch-none flex items-center gap-3 rounded-[12px] p-3 transition ${
                        enabled
                          ? 'bg-white/[0.08]'
                          : 'cursor-grab bg-white/[0.035] hover:bg-white/[0.07] active:cursor-grabbing'
                      } ${isBeingDragged ? 'scale-[0.98] opacity-45' : ''}`}
                      title={canDragRight ? '拖拽至左侧栏添加，或点击添加按钮' : '已在右侧工具栏展示'}
                    >
                      <ToolThumb iconUrl={tool.iconUrl} name={tool.name} size="card" />

                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px] font-semibold text-white">
                          {tool.name}
                        </div>
                        <div className="mt-0.5 truncate font-mono-tech text-[11px] text-zinc-400">
                          {extractHostname(tool.url)}
                        </div>
                      </div>

                      {enabled ? (
                        <button
                          type="button"
                          data-no-drag="true"
                          onClick={() => selectedIconName && void removeTool(selectedIconName, tool.id)}
                          className="flex shrink-0 items-center gap-1 rounded-[8px] bg-emerald-500/20 px-2.5 py-1.5 text-xs font-medium text-emerald-300 transition hover:bg-red-500/20 hover:text-red-300"
                          title="点击从工具栏移除"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>已添加</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-no-drag="true"
                          onClick={() => selectedIconName && void addBuiltInTool(selectedIconName, tool.id)}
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
          )}

          {/* Added Custom Tools Section */}
          {customTools.length > 0 && (
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center gap-2">
                <span
                  className="h-3 w-1 rounded-full"
                  style={{ backgroundColor: 'var(--accent)' }}
                />
                <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                  已添加的自定义工具
                </h3>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {customTools.map((tool) => (
                  <div
                    key={tool.id}
                    data-testid={`custom-tool-card-${tool.id}`}
                    className="flex items-center gap-3 rounded-[12px] bg-white/[0.06] p-3"
                  >
                    <ToolThumb iconUrl={tool.iconUrl} name={tool.name} size="card" />

                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-white">
                        {tool.name}
                      </div>
                      <div className="mt-0.5 truncate font-mono-tech text-[11px] text-zinc-400">
                        {extractHostname(tool.url)}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleRefreshCustomIcon(tool.id)}
                        disabled={refreshingId === tool.id}
                        title="重新识别网站图标"
                        className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-white/[0.08] text-zinc-300 transition hover:bg-white/16 hover:text-white disabled:opacity-45"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${refreshingId === tool.id ? 'animate-spin' : ''}`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => selectedIconName && void removeTool(selectedIconName, tool.id)}
                        title="删除此自定义工具"
                        className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-white/[0.08] text-zinc-300 transition hover:bg-red-500/20 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Floating pointer drag preview ghost portaled to document.body and clamped within Main Stage Island */}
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
              data-testid="tools-drag-ghost"
              className={`pointer-events-none fixed z-[200] flex h-[56px] w-[56px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-[14px] bg-[#1F2129]/95 shadow-[0_14px_32px_rgba(0,0,0,0.55)] backdrop-blur-md ring-2 ${
                isRemovingFromLeft ? 'ring-red-400' : 'ring-[var(--accent)]'
              }`}
              style={{
                left: ghostX,
                top: ghostY,
              }}
            >
              <ToolThumb iconUrl={drag.tool.iconUrl} name={drag.tool.name} size="dock" />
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

function ToolThumb({
  iconUrl,
  name,
  size,
}: {
  iconUrl: string;
  name: string;
  size: 'card' | 'dock' | 'preview';
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [iconUrl]);

  const boxClass =
    size === 'preview' ? 'h-10 w-10' : size === 'dock' ? 'h-9 w-9' : 'h-9 w-9';

  if (iconUrl && !failed) {
    return (
      <div
        className={`${boxClass} flex shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-white/[0.08]`}
      >
        <img
          src={iconUrl}
          alt={name}
          draggable={false}
          onError={() => setFailed(true)}
          className="h-7 w-7 select-none rounded-[6px] object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${boxClass} flex shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br from-sky-400/80 to-teal-400/80 text-sm font-bold text-slate-950 select-none`}
    >
      {(name.trim()[0] || '?').toUpperCase()}
    </div>
  );
}

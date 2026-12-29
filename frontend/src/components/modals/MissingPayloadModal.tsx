import { useState } from 'react';
import {
  CloudDownload,
  Database,
  FolderOpen,
  Play,
  XCircle,
} from 'lucide-react';
import { rpc } from '../../bridge/client';
import { hasAutomaticPayloadUpdate, useLauncherStore } from '../../store/useLauncherStore';
import { formatBytes } from '../../utils/format';
import { isPayloadReady, payloadProgressText } from '../../utils/payloadUpdates';
import { ModalShell } from '@launcher-kit/ui';

export function MissingPayloadModal() {
  const currentPrompt = useLauncherStore((s) => s.missingPayloadPrompt);
  // The store clears the prompt on close. Keep the card through its exit fade.
  const [initialPrompt] = useState(currentPrompt);
  const prompt = currentPrompt ?? initialPrompt;
  const payloads = useLauncherStore((s) => s.payloads);
  const payloadProgress = useLauncherStore((s) => s.payloadProgress);
  const payloadUpdating = useLauncherStore((s) => s.payloadUpdating);
  const migration = useLauncherStore((s) => s.migration);
  const updatePayloads = useLauncherStore((s) => s.updatePayloads);
  const cancelPayloads = useLauncherStore((s) => s.cancelPayloads);
  const importPayloadsFromDir = useLauncherStore((s) => s.importPayloadsFromDir);
  const launchGame = useLauncherStore((s) => s.launchGame);
  const openModal = useLauncherStore((s) => s.openModal);
  const clearMissingPayloadPrompt = useLauncherStore(
    (s) => s.clearMissingPayloadPrompt,
  );
  const pushToast = useLauncherStore((s) => s.pushToast);

  const [busy, setBusy] = useState(false);

  const automatic = useLauncherStore(hasAutomaticPayloadUpdate);
  const blocked = busy || payloadUpdating || automatic;
  if (!prompt) return null;

  const prog = payloadProgress[prompt.iconName];
  const activeProg = prog && !prog.done ? prog : undefined;
  const pct =
    activeProg && activeProg.totalBytes > 0
      ? Math.min(100, Math.max(0, (activeProg.downloadedBytes * 100) / activeProg.totalBytes))
      : 0;

  const handleOpenManager = () => {
    if (busy) return;
    clearMissingPayloadPrompt();
    openModal('globalSettings', 'payloads');
  };

  const handleDownloadAndLaunch = async () => {
    if (blocked) return;
    setBusy(true);
    try {
      const batch = await updatePayloads([prompt.iconName], false);
      if (!isPayloadReady(batch, prompt.iconName)) {
        const result = batch.results.find((r) => r.iconName === prompt.iconName);
        if (result?.stage === 'Cancelled') {
          pushToast('info', '已取消下载，未启动游戏。');
        } else {
          pushToast('error', result?.errorMessage || '切服资源尚未拉取成功，请重试或前往切服资源管理检查。');
        }
        return;
      }
      const targetIcon = prompt.iconName;
      clearMissingPayloadPrompt();
      await launchGame(targetIcon);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleImportAndLaunch = async () => {
    if (blocked) return;
    setBusy(true);
    try {
      const picked = await rpc<string | null>('dialog.pickFolder', {
        title: `选择包含 ${prompt.payloadDirectoryName} 的 load 目录`,
        initialDirectory: migration?.detectedLoadPath || undefined,
      });
      if (!picked) return;
      if (!await importPayloadsFromDir(picked)) return;
      const latest = useLauncherStore.getState().payloads;
      const ready = latest.some(
        (p) => p.iconName === prompt.iconName && p.directoryExists,
      );
      if (!ready) {
        pushToast(
          'warn',
          `已导入目录，但未找到 load\\${prompt.payloadDirectoryName} 下的有效文件。`,
        );
        return;
      }
      const targetIcon = prompt.iconName;
      clearMissingPayloadPrompt();
      await launchGame(targetIcon);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const isSteam = prompt.payloadDirectoryName === 'EndSteam';
  const payloadEntry = payloads.find((p) => p.iconName === prompt.iconName);

  return (
    <ModalShell
      title={`需要补齐或修复「${prompt.targetLabel}」切服资源`}
      subtitle={`需要补齐 load\\${prompt.payloadDirectoryName} 后再启动`}
      widthClass="w-[540px]"
      onClose={() => {
        if (!busy) clearMissingPayloadPrompt();
      }}
      footer={
        <>
          <button
            type="button"
            data-testid="missing-payload-open-manager"
            disabled={busy}
            onClick={handleOpenManager}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3.5 py-2 text-xs text-zinc-200 transition hover:bg-white/15 disabled:opacity-45"
          >
            <Database className="h-3.5 w-3.5" />
            <span>去切服资源管理</span>
          </button>

          {busy && payloadUpdating && prompt.supportsOnlineUpdate ? (
            <button
              type="button"
              onClick={() => void cancelPayloads()}
              className="flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-500/25"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>取消</span>
            </button>
          ) : prompt.supportsOnlineUpdate ? (
            <button
              type="button"
              data-testid="missing-payload-download-launch"
              disabled={blocked}
              onClick={() => void handleDownloadAndLaunch()}
              className="flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold transition hover:brightness-110 disabled:opacity-45"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              <CloudDownload className="h-3.5 w-3.5" />
              <span>下载修复并继续启动</span>
              <Play className="h-3 w-3 fill-current" />
            </button>
          ) : (
            <button
              type="button"
              data-testid="missing-payload-import"
              disabled={blocked}
              onClick={() => void handleImportAndLaunch()}
              className="flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold transition hover:brightness-110 disabled:opacity-45"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>从本地目录导入并继续</span>
            </button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3 text-xs text-zinc-300">
        <div className="rounded-xl border border-amber-400/25 bg-amber-400/10 p-3.5 leading-relaxed text-amber-100">
          {prompt.message}
        </div>

        {prompt.supportsOnlineUpdate ? (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 leading-relaxed text-zinc-400">
            为避免进入错误区服已暂停启动，下载仅补齐缺失或损坏文件（预计
            {payloadEntry?.iconName.startsWith('Bili') ? '约 200 MB' : '约 10–30 MB'}
            ）。
          </div>
        ) : (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 leading-relaxed text-zinc-400">
            {isSteam
              ? '请选择包含 EndSteam 子目录的 load 文件夹（含官方 Steam 渠道 DLL 与 U8Data\\config 配置）。'
              : `请先准备 load\\${prompt.payloadDirectoryName} 下的切服资源后再启动。`}
          </div>
        )}

        {busy && activeProg && (
          <div className="flex flex-col gap-1.5 rounded-xl border border-white/10 bg-black/30 p-3">
            <div className="flex items-center justify-between font-mono-tech text-[11px] text-zinc-200">
              <span className="truncate">
                {payloadProgressText(activeProg)}
              </span>
              {activeProg.totalBytes > 0 && (
                <span className="shrink-0 text-zinc-400">
                  {formatBytes(activeProg.downloadedBytes)} /{' '}
                  {formatBytes(activeProg.totalBytes)}
                </span>
              )}
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full transition-all duration-150"
                style={{
                  width: `${pct}%`,
                  backgroundColor: 'var(--accent)',
                }}
              />
            </div>
          </div>
        )}
      </div>
    </ModalShell>
  );
}

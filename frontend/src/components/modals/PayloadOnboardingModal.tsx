import { useMemo, useState } from 'react';
import {
  CheckSquare,
  CloudDownload,
  FolderOpen,
  Square,
  XCircle,
} from 'lucide-react';
import { rpc } from '../../bridge/client';
import type { ServerPayloadInfoDto } from '../../bridge/types';
import { useLauncherStore } from '../../store/useLauncherStore';
import { formatBytes } from '../../utils/format';
import { ModalShell } from './ModalShell';

function getPayloadSizeHint(p: ServerPayloadInfoDto): string {
  if (p.totalBytes > 0) return formatBytes(p.totalBytes);
  return p.iconName.startsWith('Bili') ? '约 200 MB' : '约 10–30 MB';
}

export function PayloadOnboardingModal() {
  const games = useLauncherStore((s) => s.games);
  const selectedIconName = useLauncherStore((s) => s.selectedIconName);
  const payloads = useLauncherStore((s) => s.payloads);
  const payloadProgress = useLauncherStore((s) => s.payloadProgress);
  const migration = useLauncherStore((s) => s.migration);
  const updatePayloads = useLauncherStore((s) => s.updatePayloads);
  const cancelPayloads = useLauncherStore((s) => s.cancelPayloads);
  const importPayloadsFromDir = useLauncherStore((s) => s.importPayloadsFromDir);
  const dismissPayloadOnboarding = useLauncherStore(
    (s) => s.dismissPayloadOnboarding,
  );
  const updateSettings = useLauncherStore((s) => s.updateSettings);
  const closeModal = useLauncherStore((s) => s.closeModal);
  const pushToast = useLauncherStore((s) => s.pushToast);

  const onlinePayloads = useMemo(
    () => payloads.filter((p) => p.supportsOnlineUpdate),
    [payloads],
  );

  const [selectedIcons, setSelectedIcons] = useState<string[]>(() => {
    const activeFamily =
      games.find((g) => g.iconName === selectedIconName)?.family ?? 'Endfield';
    const configuredFamily = games
      .filter(
        (g) =>
          g.family === activeFamily &&
          onlinePayloads.some((p) => p.iconName === g.iconName),
      )
      .map((g) => g.iconName);
    if (configuredFamily.length > 0) return configuredFamily;

    const configuredOnline = games
      .filter((g) => onlinePayloads.some((p) => p.iconName === g.iconName))
      .map((g) => g.iconName);
    if (configuredOnline.length > 0) return configuredOnline;

    return onlinePayloads
      .filter((p) => p.family === activeFamily)
      .map((p) => p.iconName);
  });
  const [downloading, setDownloading] = useState(false);

  const toggleIcon = (iconName: string) => {
    if (downloading) return;
    setSelectedIcons((prev) =>
      prev.includes(iconName)
        ? prev.filter((item) => item !== iconName)
        : [...prev, iconName],
    );
  };

  const selectFamily = (family: 'Endfield' | 'Arknights') => {
    if (downloading) return;
    setSelectedIcons(
      onlinePayloads
        .filter((p) => p.family === family)
        .map((p) => p.iconName),
    );
  };

  const handleImportFromDir = async () => {
    if (downloading) return;
    const picked = await rpc<string | null>('dialog.pickFolder', {
      title: '选择包含 ArkOfficial / EndOfficial / EndSteam 等的 load 目录',
      initialDirectory: migration?.detectedLoadPath || undefined,
    });
    if (!picked) return;
    try {
      const count = await importPayloadsFromDir(picked);
      if (count > 0) {
        await updateSettings({ payloadOnboardingDismissed: true });
        closeModal();
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleDownloadSelected = async () => {
    if (selectedIcons.length === 0 || downloading) return;
    setDownloading(true);
    try {
      const updated = await updatePayloads(selectedIcons, false);
      const readyCount = updated.filter(
        (p) => selectedIcons.includes(p.iconName) && p.directoryExists,
      ).length;
      if (readyCount > 0) {
        await updateSettings({ payloadOnboardingDismissed: true });
        pushToast(
          'success',
          `已准备 ${readyCount} 个区服的切服资源，可随时在设置中增补或更新。`,
        );
        closeModal();
      } else {
        pushToast('warn', '未能成功下载所选切服资源，请检查网络后重试。');
      }
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    } finally {
      setDownloading(false);
    }
  };

  const endfieldPayloads = onlinePayloads.filter((p) => p.family === 'Endfield');
  const arknightsPayloads = onlinePayloads.filter((p) => p.family === 'Arknights');

  const renderGroup = (title: string, items: ServerPayloadInfoDto[]) => {
    if (items.length === 0) return null;
    return (
      <div className="flex flex-col gap-2">
        <div className="text-xs font-semibold text-zinc-300">{title}</div>
        <div className="grid grid-cols-2 gap-2">
          {items.map((item) => {
            const checked = selectedIcons.includes(item.iconName);
            const prog = payloadProgress[item.iconName];
            const active = prog && !prog.done;
            return (
              <button
                key={item.iconName}
                type="button"
                data-testid={`payload-onboarding-item-${item.iconName}`}
                disabled={downloading}
                onClick={() => toggleIcon(item.iconName)}
                className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${
                  checked
                    ? 'border-[var(--accent)]/60 bg-white/[0.08]'
                    : 'border-white/10 bg-white/[0.025] hover:border-white/20 hover:bg-white/[0.05]'
                } disabled:opacity-65`}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  {checked ? (
                    <CheckSquare
                      className="h-4 w-4 shrink-0"
                      style={{ color: 'var(--accent)' }}
                    />
                  ) : (
                    <Square className="h-4 w-4 shrink-0 text-zinc-500" />
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-white">
                      {item.displayNameZh}
                    </div>
                    <div className="mt-0.5 truncate font-mono-tech text-[10px] text-zinc-400">
                      {active
                        ? `${prog.stage} ${prog.currentFile}`
                        : `load\\${item.payloadDirectoryName}`}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 rounded bg-white/8 px-2 py-0.5 font-mono-tech text-[10px] text-zinc-300">
                  {getPayloadSizeHint(item)}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <ModalShell
      title="按需准备切服资源"
      subtitle="安装包未内置切服资源（仅玩单一区服可直接跳过；同目录切换多服请勾选目标区服直连官方拉取）"
      widthClass="w-[640px]"
      onClose={() => {
        if (!downloading) void dismissPayloadOnboarding();
      }}
      footer={
        <>
          <button
            type="button"
            data-testid="payload-onboarding-dismiss"
            disabled={downloading}
            onClick={() => void dismissPayloadOnboarding()}
            className="rounded-xl border border-white/12 px-4 py-2 text-xs text-zinc-300 transition hover:bg-white/10 disabled:opacity-45"
          >
            仅玩单服，暂不下载
          </button>
          <button
            type="button"
            data-testid="payload-onboarding-import"
            disabled={downloading}
            onClick={() => void handleImportFromDir()}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/8 px-3.5 py-2 text-xs text-zinc-100 transition hover:bg-white/15 disabled:opacity-45"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>从本地目录导入</span>
          </button>
          {downloading ? (
            <button
              type="button"
              onClick={() => void cancelPayloads()}
              className="flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-500/25"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>取消下载</span>
            </button>
          ) : (
            <button
              type="button"
              data-testid="payload-onboarding-download"
              disabled={selectedIcons.length === 0}
              onClick={() => void handleDownloadSelected()}
              className="flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs font-bold transition hover:brightness-110 disabled:opacity-45"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              <CloudDownload className="h-3.5 w-3.5" />
              <span>下载所选资源 ({selectedIcons.length})</span>
            </button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-xs text-zinc-300">
          <span>B 服切服资源约 200 MB，官服 / 国际服约 10–30 MB；Steam 需自备 load\EndSteam。</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={downloading}
              onClick={() => selectFamily('Endfield')}
              className="rounded-lg border border-white/12 bg-white/5 px-2 py-1 text-[11px] text-zinc-200 hover:bg-white/12 disabled:opacity-45"
            >
              仅终末地
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={() => selectFamily('Arknights')}
              className="rounded-lg border border-white/12 bg-white/5 px-2 py-1 text-[11px] text-zinc-200 hover:bg-white/12 disabled:opacity-45"
            >
              仅明日方舟
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={() =>
                setSelectedIcons(onlinePayloads.map((p) => p.iconName))
              }
              className="rounded-lg border border-white/12 bg-white/5 px-2 py-1 text-[11px] text-zinc-200 hover:bg-white/12 disabled:opacity-45"
            >
              全选
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={() => setSelectedIcons([])}
              className="rounded-lg border border-white/12 bg-white/5 px-2 py-1 text-[11px] text-zinc-400 hover:bg-white/12 disabled:opacity-45"
            >
              清空
            </button>
          </div>
        </div>

        {renderGroup('明日方舟：终末地', endfieldPayloads)}
        {renderGroup('明日方舟', arknightsPayloads)}
      </div>
    </ModalShell>
  );
}

import { useState } from 'react';
import { AppUpdatePanel as KitAppUpdatePanel } from '@launcher-kit/ui';
import { ChevronDown } from 'lucide-react';
import { isWebView2, rpc } from '../bridge/client';
import type { AppUpdateInfo, UpdateMirrorOptionDto } from '../bridge/types';
import { useLauncherStore } from '../store/useLauncherStore';

export function AppUpdatePanel({
  updateMirror = 'auto',
  updateMirrors = [],
  onChangeMirror,
}: {
  updateMirror?: string;
  updateMirrors?: UpdateMirrorOptionDto[];
  onChangeMirror?: (mirrorId: string) => void;
}) {
  const availableUpdate = useLauncherStore((s) => s.availableUpdate);
  const setAvailableUpdate = useLauncherStore((s) => s.setAvailableUpdate);
  const [showAdvancedNodes, setShowAdvancedNodes] = useState(
    () => updateMirror !== 'auto' && updateMirror !== 'direct',
  );

  const primarySources = updateMirrors.filter((m) => m.id === 'auto' || m.id === 'direct');
  const advancedSources = updateMirrors.filter((m) => m.id !== 'auto' && m.id !== 'direct');
  const visibleSources =
    showAdvancedNodes || primarySources.length === 0 ? updateMirrors : primarySources;

  return (
    <KitAppUpdatePanel
      native={isWebView2()}
      sourceLabel="更新下载源"
      sources={visibleSources}
      selectedSourceId={updateMirror}
      onSelectSource={onChangeMirror}
      extraSourceControl={
        advancedSources.length > 0 ? (
          <button
            type="button"
            onClick={() => setShowAdvancedNodes((v) => !v)}
            className="inline-flex w-fit items-center gap-1 pt-0.5 text-[11px] text-zinc-400 transition hover:text-zinc-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <span>{showAdvancedNodes ? '收起镜像节点' : `指定镜像节点（${advancedSources.length}）`}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${showAdvancedNodes ? 'rotate-180' : ''}`}
            />
          </button>
        ) : undefined
      }
      initialUpdate={availableUpdate}
      onUpdateChange={(next) => setAvailableUpdate(next?.available ? next : null)}
      checkingText={
        updateMirror === 'direct'
          ? '正在直连 GitHub 检查更新…'
          : '正在检查更新…'
      }
      onCheck={async () => {
        const info = await rpc<AppUpdateInfo>('app.checkUpdate');
        return { ...info, sourceName: info.sourceName ?? undefined };
      }}
      onPrepare={async () => {
        const info = await rpc<AppUpdateInfo>('app.prepareUpdate');
        return { ...info, sourceName: info.sourceName ?? undefined };
      }}
      onInstall={async () => {
        await rpc('app.installUpdate');
      }}
      onOpenExternal={async (url) => {
        await rpc('app.openExternal', { url });
      }}
    />
  );
}

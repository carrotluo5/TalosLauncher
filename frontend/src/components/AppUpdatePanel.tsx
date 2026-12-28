import { AppUpdatePanel as KitAppUpdatePanel } from '@launcher-kit/ui';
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

  const modeBadge =
    updateMirror === 'direct'
      ? 'GitHub 直连'
      : updateMirror === 'auto'
        ? '镜像优先 · GitHub 兜底'
        : '指定镜像 · GitHub 兜底';

  return (
    <KitAppUpdatePanel
      native={isWebView2()}
      modeBadge={modeBadge}
      sourceLabel="更新下载源"
      sources={updateMirrors}
      selectedSourceId={updateMirror}
      onSelectSource={onChangeMirror}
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

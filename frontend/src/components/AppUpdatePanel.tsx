import { AppUpdatePanel as KitAppUpdatePanel } from '@launcher-kit/ui';
import { isWebView2, rpc } from '../bridge/client';
import type { AppUpdateInfo, UpdateMirrorOptionDto } from '../bridge/types';

export function AppUpdatePanel({
  updateMirror = 'auto',
  updateMirrors = [],
  onChangeMirror,
}: {
  updateMirror?: string;
  updateMirrors?: UpdateMirrorOptionDto[];
  onChangeMirror?: (mirrorId: string) => void;
}) {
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
      checkingText={
        updateMirror === 'direct'
          ? '正在连接 GitHub 检查发布版本…'
          : '正在通过加速镜像检查发布版本（失败时自动回退 GitHub）…'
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

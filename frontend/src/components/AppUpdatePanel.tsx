import { useState } from 'react';
import { ArrowDownToLine, ExternalLink, RefreshCw } from 'lucide-react';
import { isWebView2, rpc } from '../bridge/client';
import type { AppUpdateInfo, UpdateMirrorOptionDto } from '../bridge/types';
import { formatBytes } from '../utils/format';

export function AppUpdatePanel({
  updateMirror = 'auto',
  updateMirrors = [],
  onChangeMirror,
}: {
  updateMirror?: string;
  updateMirrors?: UpdateMirrorOptionDto[];
  onChangeMirror?: (mirrorId: string) => void;
}) {
  const [update, setUpdate] = useState<AppUpdateInfo | null>(null);
  const [phase, setPhase] = useState<'idle' | 'checking' | 'downloading' | 'installing'>('idle');
  const [error, setError] = useState('');
  const busy = phase !== 'idle';
  const native = isWebView2();
  const actionClass = 'inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 font-medium text-white hover:bg-white/10 disabled:opacity-45';
  const selectedMirror = updateMirrors.find((m) => m.id === updateMirror) ?? updateMirrors[0];
  const modeBadge =
    updateMirror === 'direct'
      ? 'GitHub 直连'
      : updateMirror === 'auto'
        ? '镜像优先 · GitHub 兜底'
        : '指定镜像 · GitHub 兜底';

  async function checkUpdate() {
    setPhase('checking');
    setError('');
    setUpdate(null);
    try {
      setUpdate(await rpc<AppUpdateInfo>('app.checkUpdate'));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPhase('idle');
    }
  }

  async function installUpdate() {
    setPhase('downloading');
    setError('');
    try {
      const prepared = await rpc<AppUpdateInfo>('app.prepareUpdate');
      setUpdate(prepared);
      if (!prepared.available) {
        setPhase('idle');
        return;
      }
      setPhase('installing');
      await rpc('app.installUpdate');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase('idle');
    }
  }

  const sourceSuffix = update?.sourceName ? ` · 来源：${update.sourceName}` : '';
  const status = phase === 'checking'
    ? (updateMirror === 'direct'
      ? '正在连接 GitHub 检查发布版本…'
      : '正在通过加速镜像检查发布版本（失败时自动回退 GitHub）…')
    : phase === 'downloading' ? '正在下载并校验更新包…'
    : phase === 'installing' ? '正在关闭启动器并安装更新…'
    : update?.available ? `可更新到 v${update.latestVersion}${update.downloadBytes > 0 ? `（${formatBytes(update.downloadBytes)}）` : ''}${sourceSuffix}`
    : update ? `当前版本已是最新版本${update.sourceName ? `（来源：${update.sourceName}）` : ''}。`
    : native ? '' : '请在桌面启动器内检查更新。';

  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-white">启动器更新</h3>
        <span className="rounded-md bg-white/8 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
          {modeBadge}
        </span>
      </div>

      {updateMirrors.length > 0 && (
        <div className="mt-3 flex flex-col gap-2">
          <div className="text-[11px] font-medium text-zinc-400">更新下载源</div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="更新下载源">
            {updateMirrors.map((mirror) => {
              const active = mirror.id === (selectedMirror?.id ?? updateMirror);
              return (
                <button
                  key={mirror.id}
                  type="button"
                  aria-pressed={active}
                  disabled={busy || !onChangeMirror}
                  onClick={() => onChangeMirror?.(mirror.id)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors disabled:opacity-45 ${
                    active
                      ? 'border-white/35 bg-white/12 text-white'
                      : 'border-white/10 bg-white/[0.025] text-zinc-300 hover:border-white/20 hover:text-white'
                  }`}
                >
                  {mirror.name}
                </button>
              );
            })}
          </div>
          {selectedMirror?.description && (
            <p className="text-[11px] leading-4 text-zinc-400">{selectedMirror.description}</p>
          )}
        </div>
      )}

      {(status || error) && (
        <p role={error ? 'alert' : 'status'} className={`mt-3 break-words ${error ? 'text-red-300' : 'text-zinc-300'}`}>
          {error || status}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={actionClass} disabled={!native || busy} onClick={() => void checkUpdate()}>
          <RefreshCw className={`h-4 w-4 ${phase === 'checking' ? 'animate-spin' : ''}`} />
          检查更新
        </button>
        {update?.available && (
          <button type="button" className={actionClass} disabled={busy} onClick={() => void installUpdate()}>
            <ArrowDownToLine className="h-4 w-4" />
            下载、安装并重启
          </button>
        )}
        {update?.releaseUrl && (
          <button
            type="button"
            className={actionClass}
            onClick={() => void rpc('app.openExternal', { url: update.releaseUrl }).catch((err: unknown) => {
              setError(err instanceof Error ? err.message : String(err));
            })}
          >
            <ExternalLink className="h-4 w-4" />
            GitHub 发布说明
          </button>
        )}
      </div>
    </section>
  );
}

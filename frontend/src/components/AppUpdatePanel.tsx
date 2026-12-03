import { useState } from 'react';
import { ArrowDownToLine, ExternalLink, RefreshCw } from 'lucide-react';
import { isWebView2, rpc } from '../bridge/client';
import type { AppUpdateInfo } from '../bridge/types';
import { formatBytes } from '../utils/format';

export function AppUpdatePanel() {
  const [update, setUpdate] = useState<AppUpdateInfo | null>(null);
  const [phase, setPhase] = useState<'idle' | 'checking' | 'downloading' | 'installing'>('idle');
  const [error, setError] = useState('');
  const busy = phase !== 'idle';
  const native = isWebView2();
  const actionClass = 'inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 font-medium text-white hover:bg-white/10 disabled:opacity-45';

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

  const status = phase === 'checking' ? '正在检查 GitHub 发布版本…'
    : phase === 'downloading' ? '正在下载并校验更新包…'
    : phase === 'installing' ? '正在关闭启动器并安装更新…'
    : update?.available ? `可更新到 v${update.latestVersion}${update.downloadBytes > 0 ? `（${formatBytes(update.downloadBytes)}）` : ''}`
    : update ? '当前版本已是最新版本。'
    : native ? '' : '请在桌面启动器内检查更新。';

  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <h3 className="font-semibold text-white">启动器更新</h3>
      {(status || error) && (
        <p role={error ? 'alert' : 'status'} className={`mt-2 break-words ${error ? 'text-red-300' : 'text-zinc-300'}`}>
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

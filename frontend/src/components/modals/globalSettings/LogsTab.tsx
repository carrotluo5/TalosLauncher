import { Copy, FolderOpen, RefreshCw } from 'lucide-react';
import { rpc } from '../../../bridge/client';

export function LogsTab({
  logsDir,
  logsText,
  onRefresh,
  onCopied,
  showError,
}: {
  logsDir: string;
  logsText: string;
  onRefresh: () => void;
  onCopied: () => void;
  showError: (err: unknown) => void;
}) {
  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="min-w-0 truncate text-xs text-zinc-400 font-mono-tech" title={logsDir}>
          {logsDir}
        </span>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>刷新</span>
          </button>
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(logsText)
                .then(onCopied)
                .catch(showError);
            }}
            className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>复制</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void rpc('settings.openDir', { kind: 'logs' }).catch(showError)
            }
            className="flex items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>打开目录</span>
          </button>
        </div>
      </div>
      <pre className="min-h-0 flex-1 overflow-auto rounded-xl border border-white/10 bg-black/55 p-3 font-mono-tech text-[11px] leading-relaxed text-zinc-300 whitespace-pre-wrap break-all">
        {logsText || '暂无日志输出。'}
      </pre>
    </div>
  );
}

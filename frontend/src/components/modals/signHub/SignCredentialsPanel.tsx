import { useEffect, useRef } from 'react';
import { ScrollText, Trash2 } from 'lucide-react';
import type { SignProvider, SignProviderStateDto } from '../../../bridge/types';

interface SignCredentialsPanelProps {
  signTab: SignProvider;
  activeState: SignProviderStateDto | null;
  onRemoveToken: (provider: SignProvider, index: number) => void;
  onClearTokens: (provider: SignProvider) => void;
  onClearLogs: (provider: SignProvider) => void;
}

export function SignCredentialsPanel({
  signTab,
  activeState,
  onRemoveToken,
  onClearTokens,
  onClearLogs,
}: SignCredentialsPanelProps) {
  const logBoxRef = useRef<HTMLDivElement | null>(null);
  const logs = activeState?.logs ?? [];

  useEffect(() => {
    const el = logBoxRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [logs.length, signTab]);

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-200">
          已保存 Token ({activeState?.tokenCount ?? 0})
        </span>
        {(activeState?.tokenCount ?? 0) > 0 && (
          <button
            type="button"
            onClick={() => onClearTokens(signTab)}
            className="flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] text-red-300 transition hover:bg-red-500/15"
          >
            <Trash2 className="h-3 w-3" />
            <span>清空全部</span>
          </button>
        )}
      </div>

      <div className="flex max-h-[88px] flex-wrap gap-1.5 overflow-y-auto">
        {(activeState?.maskedTokens ?? []).length === 0 ? (
          <div className="text-xs text-zinc-400">暂无已绑定 Token，请在左侧登录或导入。</div>
        ) : (
          activeState?.maskedTokens.map((masked, idx) => (
            <span
              key={`${masked}_${idx}`}
              className="flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 font-mono-tech text-[11px] text-zinc-200"
            >
              <span>
                #{idx + 1} {masked}
              </span>
              <button
                type="button"
                onClick={() => onRemoveToken(signTab, idx)}
                title="删除此 Token"
                className="text-zinc-400 transition hover:text-red-300"
              >
                ×
              </button>
            </span>
          ))
        )}
      </div>

      <div className="flex items-center justify-between border-t border-white/10 pt-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
          <ScrollText className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
          <span>签到日志</span>
        </div>
        {logs.length > 0 && (
          <button
            type="button"
            onClick={() => onClearLogs(signTab)}
            className="text-[11px] text-zinc-400 transition hover:text-zinc-200"
          >
            清空日志
          </button>
        )}
      </div>

      <div
        ref={logBoxRef}
        className="h-[155px] overflow-y-auto rounded-xl border border-white/10 bg-black/30 p-2.5 font-mono-tech text-[11px] leading-relaxed text-zinc-300"
      >
        {logs.length === 0 ? (
          <div className="text-zinc-500">暂无签到日志。</div>
        ) : (
          logs.map((line, idx) => (
            <div key={idx} className="whitespace-pre-wrap break-all">
              {line}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

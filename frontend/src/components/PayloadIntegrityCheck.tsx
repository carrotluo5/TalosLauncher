import { useState, type ReactNode } from 'react';
import { LoaderCircle, ShieldCheck } from 'lucide-react';
import { rpc } from '../bridge/client';
import type { PayloadIntegrityDto, ServerPayloadInfoDto } from '../bridge/types';
import { useLauncherStore } from '../store/useLauncherStore';

export function PayloadIntegrityCheck({
  profile,
  disabled,
  children,
}: {
  profile: ServerPayloadInfoDto;
  disabled: boolean;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{ profile: ServerPayloadInfoDto; result: PayloadIntegrityDto }>();
  const pushToast = useLauncherStore((s) => s.pushToast);
  const result = last?.profile === profile && !disabled ? last.result : undefined;
  const check = async () => {
    setBusy(true);
    setLast(undefined);
    try {
      const checked = await rpc<PayloadIntegrityDto>('payloads.checkIntegrity', { iconName: profile.iconName });
      if (useLauncherStore.getState().payloads.find((p) => p.iconName === profile.iconName) !== profile) return;
      setLast({ profile, result: checked });
      const kind = checked.status === 'verified' ? 'success'
        : checked.status === 'partial' ? 'info'
        : checked.status === 'warning' ? 'warn' : 'error';
      const action = kind === 'error'
        ? profile.supportsOnlineUpdate ? '点击右侧“检查更新”即可修复。' : '请重新导入切服资源。'
        : '';
      pushToast(kind, `${profile.displayNameZh} · ${checked.message}${action}`);
    } catch (error) {
      pushToast('error', error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const tone = !result ? 'text-zinc-200'
    : result.status === 'verified' ? 'text-emerald-300'
    : result.status === 'partial' ? 'text-sky-300'
    : result.status === 'warning' ? 'text-amber-300' : 'text-red-300';
  const labels = { verified: '已校验', partial: '部分校验', missing: '缺少文件', corrupt: '需要修复', warning: '需确认' };

  return (
    <>
      {busy ? <span className="text-[11px] text-zinc-300">校验中</span> : result ? (
        <span title={result.message} className={`rounded bg-white/5 px-2 py-0.5 text-[11px] ${tone}`}>{labels[result.status]}</span>
      ) : children}
      <button
        type="button"
        data-testid={`payload-integrity-${profile.iconName}`}
        aria-label={`检查${profile.displayNameZh}切服资源完整性`}
        title={result?.message || '检查本地切服资源完整性'}
        disabled={busy || disabled}
        onClick={() => void check()}
        className={`rounded-lg border border-white/12 bg-white/5 p-1.5 hover:bg-white/12 disabled:opacity-40 ${tone}`}
      >
        {busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <ShieldCheck className="h-3.5 w-3.5" />}
      </button>
    </>
  );
}

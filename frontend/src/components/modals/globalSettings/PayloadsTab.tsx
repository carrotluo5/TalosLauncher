import { KitCheckbox, SettingsGroup } from '@launcher-kit/ui';
import { CloudDownload, FolderOpen, RefreshCw, XCircle } from 'lucide-react';
import type { PayloadProgressEvent, ServerPayloadInfoDto } from '../../../bridge/types';
import { formatBytes } from '../../../utils/format';
import { payloadProgressText } from '../../../utils/payloadUpdates';
import { PayloadIntegrityCheck } from '../../PayloadIntegrityCheck';

function payloadBadge(profile: ServerPayloadInfoDto, progress?: PayloadProgressEvent): [string, string, boolean] {
  if (progress?.failed) return ['更新失败', 'bg-red-500/15 text-red-300', true];
  if (progress?.stage === 'Cancelled') return ['已取消', 'bg-zinc-700/40 text-zinc-300', true];
  if (progress && !progress.done) return ['更新中', 'bg-amber-500/15 text-amber-300', true];
  if (profile.isCurrentVersion) return ['已是最新', 'text-zinc-400', false];
  if (profile.directoryExists) return ['已就绪', 'text-zinc-300', false];
  return ['未拉取', 'bg-zinc-700/40 text-zinc-300', true];
}

export function PayloadsTab({
  payloads,
  payloadProgress,
  payloadUpdating,
  importing,
  automatic,
  payloadBusy,
  failedTargets,
  onImportFolder,
  onUpdateTargets,
  onCancel,
  onSetAutoUpdate,
  showError,
}: {
  payloads: ServerPayloadInfoDto[];
  payloadProgress: Record<string, PayloadProgressEvent>;
  payloadUpdating: boolean;
  importing: boolean;
  automatic: boolean;
  payloadBusy: boolean;
  failedTargets: string[];
  onImportFolder: () => Promise<void>;
  onUpdateTargets: (targets: string[]) => Promise<void>;
  onCancel: () => Promise<void>;
  onSetAutoUpdate: (iconName: string, enabled: boolean) => Promise<void>;
  showError: (err: unknown) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.025] p-3">
        <div className="text-xs text-zinc-400">
          Steam 需自备{' '}
          <code className="rounded bg-black/50 px-1 py-0.5 text-zinc-200">
            load\EndSteam
          </code>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={payloadBusy}
            onClick={() => void onImportFolder().catch(showError)}
            className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/8 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/15 disabled:opacity-40"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>{importing ? '导入中…' : '从本地目录导入'}</span>
          </button>
          {!payloadBusy && failedTargets.length > 0 && (
            <button
              type="button"
              data-testid="payload-retry-failed"
              onClick={() => void onUpdateTargets(failedTargets)}
              className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-xs text-amber-200 hover:bg-amber-400/20"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>重试失败项 ({failedTargets.length})</span>
            </button>
          )}
          {payloadUpdating ? (
            <button
              type="button"
              onClick={() => void onCancel()}
              className="flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs text-red-200 hover:bg-red-500/25"
            >
              <XCircle className="h-3.5 w-3.5" />
              <span>取消</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={payloadBusy || !payloads.some((p) => p.supportsOnlineUpdate)}
              onClick={() =>
                void onUpdateTargets(
                  payloads
                    .filter((p) => p.supportsOnlineUpdate)
                    .map((p) => p.iconName),
                )
              }
              className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition hover:brightness-110 disabled:opacity-40"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
            >
              <CloudDownload className="h-3.5 w-3.5" />
              <span>全部检查更新</span>
            </button>
          )}
        </div>
      </div>

      <p className="text-xs leading-5 text-zinc-400">
        {automatic
          ? '正在自动更新切服资源，可在下载中心查看。'
          : '勾选启用自动更新；右侧可校验本地文件或手动刷新。'}
      </p>
      <SettingsGroup>
        {payloads.map((p) => {
          const prog = payloadProgress[p.iconName];
          const progressText = prog?.stage === 'Cancelled' ? '' : payloadProgressText(prog);
          const [badge, color, isPill] = payloadBadge(p, prog);
          return (
            <div
              key={p.iconName}
              className="flex items-center justify-between gap-3 px-3.5 py-2 transition-colors hover:bg-white/[0.04]"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                {p.supportsOnlineUpdate ? (
                  <KitCheckbox
                    checked={p.autoUpdateEnabled}
                    disabled={payloadBusy}
                    title="游戏更新后自动更新此服切服资源"
                    ariaLabel="游戏更新后自动更新此服切服资源"
                    onChange={(checked) =>
                      void onSetAutoUpdate(p.iconName, checked).catch(showError)
                    }
                  />
                ) : (
                  <span className="h-[18px] w-[18px] shrink-0" />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-[13px] font-medium text-zinc-100">
                      {p.displayNameZh}
                    </span>
                    <span className="rounded bg-white/8 px-1.5 py-0.5 font-mono-tech text-[11px] leading-none text-zinc-300">
                      {p.payloadDirectoryName}
                    </span>
                  </div>
                  <div
                    title={progressText || undefined}
                    className={`mt-0.5 truncate font-mono-tech text-[11px] ${prog?.failed ? 'text-red-300' : 'text-zinc-400'}`}
                  >
                    {progressText || (p.directoryExists
                      ? `v${p.version || '?'} · ${p.fileCount} 文件 · ${formatBytes(p.totalBytes)}`
                      : '未拉取')}
                  </div>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <PayloadIntegrityCheck profile={p} disabled={payloadBusy}>
                  <span
                    className={
                      isPill
                        ? `rounded px-2 py-0.5 text-[11px] font-medium leading-none ${color}`
                        : `px-1 text-[11px] font-normal leading-none ${color}`
                    }
                  >
                    {badge}
                  </span>
                </PayloadIntegrityCheck>
                {p.supportsOnlineUpdate && (
                  <button
                    type="button"
                    disabled={payloadBusy}
                    onClick={() => void onUpdateTargets([p.iconName])}
                    className="rounded-lg border border-white/12 bg-white/5 p-1.5 text-zinc-200 hover:bg-white/12 disabled:opacity-40"
                    title="检查更新"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </SettingsGroup>
    </div>
  );
}

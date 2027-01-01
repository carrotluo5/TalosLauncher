import { useState } from 'react';
import {
  ArrowDownToLine, CircleCheck, CircleSlash, Clock3, CloudDownload, Database,
  FileWarning, FolderDown, LoaderCircle, Pause, Play, RefreshCw, ShieldCheck, Trash2, X,
} from 'lucide-react';
import { hasAutomaticPayloadUpdate, useLauncherStore } from '../../store/useLauncherStore';
import {
  clearHistory, isWorking, sameRoot, useDownloadTasks, type DownloadTask,
} from '../../store/downloadTasks';
import { formatBytes, formatSpeed } from '../../utils/format';
import { summarizePayloadUpdate } from '../../utils/payloadUpdates';
import { ModalShell } from '@launcher-kit/ui';

const kinds = {
  update: ['安装与更新', ArrowDownToLine], preload: ['预下载', CloudDownload],
  repair: ['校验修复', ShieldCheck], payload: ['切服资源', Database],
} as const;
const states = {
  queued: ['排队中', Clock3, 'text-zinc-300'],
  running: ['进行中', LoaderCircle, 'text-[var(--accent)]'],
  pausing: ['正在暂停', LoaderCircle, 'text-amber-200'],
  paused: ['已暂停', Pause, 'text-amber-200'],
  completed: ['已完成', CircleCheck, 'text-emerald-300'],
  cancelled: ['已取消', CircleSlash, 'text-zinc-400'],
  failed: ['失败', FileWarning, 'text-red-300'],
} as const;
const tabs = ['全部', '进行中', '已暂停', '失败', '完成与取消'] as const;
const group = (t: DownloadTask) =>
  isWorking(t) ? 1 : t.state === 'paused' ? 2 : t.state === 'failed' ? 3 : 4;
const action = 'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-2 text-xs font-medium text-zinc-100 transition hover:bg-white/12 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:opacity-45';

export function DownloadsModal() {
  const tasks = useDownloadTasks();
  const close = useLauncherStore((s) => s.closeModal);
  const open = useLauncherStore((s) => s.openModal);
  const batch = useLauncherStore((s) => s.payloadUpdating);
  const cancel = useLauncherStore((s) => s.cancelPayloads);
  const [filter, setFilter] = useState(0);
  const active = tasks.filter(isWorking);
  const speed = active.reduce((sum, t) => sum + t.speed, 0);
  const visible = tasks.filter((t) => !filter || group(t) === filter)
    .sort((a, b) => group(a) - group(b) || (isWorking(a) ? a.id - b.id : b.updatedAt - a.updatedAt));
  return (
    <ModalShell
      title="下载任务中心"
      subtitle="关闭面板后，下载任务将继续在后台运行。"
      widthClass="w-[780px]"
      onClose={close}
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <button type="button" className={action} onClick={() => open('globalSettings', 'payloads')}>
            <Database className="h-3.5 w-3.5" />管理切服资源
          </button>
          <div className="flex items-center gap-2">
            {batch && (
              <button type="button" className={action + ' text-red-200'} onClick={() => void cancel()}>
                <X className="h-3.5 w-3.5" />取消本批切服下载
              </button>
            )}
            <button
              type="button" className={action} disabled={!tasks.some((t) => group(t) > 2)}
              title="只清除已结束的记录，保留下载文件和暂停的任务"
              onClick={() => { clearHistory(); setFilter(0); }}
            >
              <Trash2 className="h-3.5 w-3.5" />清除已结束记录
            </button>
          </div>
        </div>
      }
    >
      <div className="flex min-h-[320px] flex-col gap-4" data-testid="download-center">
        <div className="flex items-center justify-between gap-3">
          <div role="group" aria-label="筛选任务" className="flex gap-1 rounded-xl bg-black/20 p-1">
            {tabs.map((label, index) => {
              const count = index ? tasks.filter((t) => group(t) === index).length : tasks.length;
              return (
                <button key={label} type="button" aria-pressed={filter === index} onClick={() => setFilter(index)}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-400 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] aria-pressed:bg-white/12 aria-pressed:text-[var(--accent)]">
                  {label}{count > 0 && <span className="ml-1 tabular-nums">{count}</span>}
                </button>
              );
            })}
          </div>
          {speed > 0 && <span className="text-xs tabular-nums text-zinc-300" title="游戏安装与更新下载速度">{formatSpeed(speed)}</span>}
        </div>
        {visible.length ? (
          <div className="flex flex-col gap-2.5">
            {visible.map((task) => <TaskRow task={task} key={task.id} onRetry={() => setFilter(0)} />)}
          </div>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
            <FolderDown className="mb-2 h-9 w-9 text-zinc-500" strokeWidth={1.4} />
            <h3 className="text-sm font-semibold text-zinc-100">{filter ? '此分类下暂无任务' : '暂无下载任务'}</h3>
            <p className="text-xs text-zinc-400">在主页发起游戏安装、更新、预下载或修复后，可在这里查看进度。</p>
            <button type="button" onClick={filter ? () => setFilter(0) : close} className="mt-2 text-xs font-medium text-[var(--accent)]">
              {filter ? '查看全部任务' : '返回主页'}
            </button>
          </div>
        )}
      </div>
    </ModalShell>
  );
}

function TaskRow({ task, onRetry }: { task: DownloadTask; onRetry: () => void }) {
  const { kind, iconName, state } = task;
  const game = useLauncherStore((s) => s.games.find((g) => g.iconName === iconName));
  const profile = useLauncherStore((s) => s.payloads.find((p) => p.iconName === iconName));
  const payloadBusy = useLauncherStore((s) => s.payloadUpdating || hasAutomaticPayloadUpdate(s));
  const pause = useLauncherStore((s) => s.pauseUpdate);
  const [label, Icon] = kinds[kind];
  const [status, StatusIcon, tone] = states[state];
  const isPayload = kind === 'payload';
  const installation = useLauncherStore((s) => s.statuses[iconName]?.installPath);
  const matches = game?.supportsGameManagement &&
    (!task.root || sameRoot(task.root, game.rootPath || installation || ''));
  const canRetry = isPayload ? profile?.supportsOnlineUpdate && !payloadBusy : matches;
  const working = isWorking(task);
  const transferred = task.total > 0 ? `${formatBytes(task.downloaded)} / ${formatBytes(task.total)}` : '';
  const details = [transferred, task.speed > 0 ? formatSpeed(task.speed) : ''].filter(Boolean).join(' · ');
  const percent = Math.max(0, Math.min(100, task.percent));
  const retry = async () => {
    onRetry();
    const store = useLauncherStore.getState();
    if (kind === 'payload') {
      try {
        const result = summarizePayloadUpdate(await store.updatePayloads([iconName]));
        store.pushToast(result.kind, result.message);
      } catch (error) {
        store.pushToast('error', error instanceof Error ? error.message : String(error));
      }
    } else {
      await ({ update: store.startUpdate, preload: store.startPreload, repair: store.startRepair })[kind](iconName);
    }
  };
  return (
    <section className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4" data-task-state={state}>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-black/20 text-[var(--accent)]">
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <h3 className="min-w-0 truncate text-sm font-semibold text-white">{game?.displayName || profile?.displayNameZh || iconName}</h3>
          <span className="shrink-0 rounded-md bg-white/5 px-2 py-0.5 text-[11px] text-zinc-300">{task.automatic ? '自动更新 · ' : ''}{label}</span>
          <span className={`ml-auto flex shrink-0 items-center gap-1 text-xs ${tone}`}>
            <StatusIcon className={`h-3.5 w-3.5 ${working && state !== 'queued' ? 'animate-spin' : ''}`} />{status}
          </span>
        </div>
        {(working || state === 'paused') && (task.total > 0 || percent > 0) && (
          <div className="mt-3 flex items-center gap-3">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={label}
              aria-valuenow={Math.round(percent)} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded-full bg-[var(--accent)] transition-[width]" style={{ width: percent + '%' }} />
            </div>
            <span className="text-xs tabular-nums text-zinc-200">{percent.toFixed(1)}%</span>
          </div>
        )}
        <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-zinc-400">
          <span className={state === 'failed' ? 'break-all text-red-200' : 'truncate'} title={task.message || task.root}>
            {state === 'queued' ? '等待前面的渠道完成' : task.message || (working ? '正在准备…' : task.root || status)}
          </span>
          <span className="shrink-0 tabular-nums">{details || new Date(task.updatedAt).toLocaleTimeString('zh-CN')}</span>
        </div>
      </div>
      {kind === 'update' && task.canPause && matches && (
        <button type="button" className={action} onClick={() => void pause(iconName)}><Pause className="h-3.5 w-3.5" />暂停</button>
      )}
      {['paused', 'failed', 'cancelled'].includes(state) && (
        <button type="button" disabled={!canRetry} className={action} onClick={() => void retry()}
          title={!canRetry ? '请检查渠道目录或等待当前任务结束' : undefined}>
          {state === 'paused' ? <><Play className="h-3.5 w-3.5" />继续</> : <><RefreshCw className="h-3.5 w-3.5" />重试</>}
        </button>
      )}
    </section>
  );
}

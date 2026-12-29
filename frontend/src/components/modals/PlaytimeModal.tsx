import { useEffect, useRef, useState } from 'react';
import { useIsPresent } from 'framer-motion';
import { Check, RefreshCw } from 'lucide-react';
import { rpc } from '../../bridge/client';
import { useLauncherStore } from '../../store/useLauncherStore';
import { formatPlaytime, playtimeView, type PlaytimeStats } from '../../utils/playtime';
import { createPlaytimeRefresh, type RefreshFeedback } from '../../utils/playtimeRefresh';
import { ModalShell } from '@launcher-kit/ui';

const labels: Record<string, string> = { '': '全部游戏', Arknights: '明日方舟', Endfield: '终末地' };
const choiceClass = 'rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white aria-pressed:bg-white/12 aria-pressed:text-[var(--accent)]';

export function PlaytimeModal() {
  const close = useLauncherStore((s) => s.closeModal);
  const running = useLauncherStore((s) => s.games.some((game) => s.statuses[game.iconName]?.isRunning));
  const wasRunning = useRef(running);
  const present = useIsPresent();
  const [stats, setStats] = useState<PlaytimeStats>();
  const [feedback, setFeedback] = useState<RefreshFeedback>({ state: 'idle' });
  const session = useRef<ReturnType<typeof createPlaytimeRefresh> | null>(null);
  const [gameId, setGameId] = useState('');
  const [range, setRange] = useState<7 | 30>(7);

  useEffect(() => {
    if (!present) return;
    session.current = createPlaytimeRefresh(() => rpc<PlaytimeStats>('playtime.getStats'), setStats, setFeedback);
    return () => {
      session.current?.stop();
      session.current = null;
    };
  }, [present]);

  useEffect(() => {
    if (!present) return;
    const load = () => void session.current?.refresh();
    const exited = wasRunning.current && !running;
    wasRunning.current = running;
    const start = window.setTimeout(exited ? () => session.current?.refreshAfterExit() : load, 0);
    const poll = running ? window.setInterval(load, 30_000) : undefined;
    return () => {
      window.clearTimeout(start);
      window.clearInterval(poll);
    };
  }, [present, running]);

  const view = stats && playtimeView(stats, gameId, range);
  const busy = feedback.state === 'refreshing';
  const success = feedback.state === 'success';
  const failed = feedback.state === 'error';
  const status = busy ? '刷新中' : success ? '已刷新' : failed ? '重试' : '刷新';
  return (
    <ModalShell
      title="游玩时长"
      subtitle="按本地日期统计，每周从周一开始。同一游戏的各渠道合并计算。"
      widthClass="w-[740px]"
      onClose={close}
    >
      <div className="flex min-h-[460px] flex-col gap-4" data-testid="playtime-modal">
        <div className="flex items-center justify-between gap-3">
          <div className="flex shrink-0 gap-1 rounded-xl bg-black/20 p-1" role="group" aria-label="选择游戏">
            {['', ...(stats?.games.map((game) => game.gameId) ?? [])].map((id) => (
              <button key={id} type="button" className={choiceClass} aria-pressed={id === gameId} onClick={() => setGameId(id)}>
                {labels[id] || id}
              </button>
            ))}
          </div>
          <div className="flex min-w-0 items-center gap-3">
            {failed && (
              <p role="alert" className="truncate text-xs text-red-300" title={feedback.message}>
                刷新失败　{feedback.message}
              </p>
            )}
            <button
              type="button"
              data-testid="playtime-refresh"
              data-state={feedback.state}
              aria-busy={busy}
              disabled={busy || !present}
              onClick={() => void session.current?.refresh(true)}
              className={`flex h-9 w-[92px] shrink-0 items-center justify-center gap-2 rounded-lg border text-xs font-medium transition-colors
                ${success ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300'
                  : busy ? 'border-white/15 bg-white/10 text-[var(--accent)]'
                  : 'border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10 hover:text-white'}`}
            >
              {success ? <Check aria-hidden="true" className="h-4 w-4" /> : (
                <RefreshCw aria-hidden="true" className={`h-3.5 w-3.5 ${busy ? 'motion-safe:animate-spin' : ''}`} />
              )}
              <span data-testid="playtime-refresh-status">{status}</span>
            </button>
            <span role="status" aria-atomic="true" className="sr-only">
              {busy ? '正在刷新游玩时长' : success ? '游玩时长已刷新' : ''}
            </span>
          </div>
        </div>
        {!stats && <p className="my-auto text-center text-sm text-zinc-400">
          {failed ? '无法读取本地时长记录，请重试。' : '正在读取本地记录…'}
        </p>}
        {view && (
          <>
            <dl className="grid grid-cols-4 divide-x divide-white/10 rounded-xl bg-white/[0.045] py-4">
              {Object.entries({ 今天: view.today, 本周: view.week, 本月: view.month, 累计: view.total }).map(([label, seconds]) => (
                <div className="px-4" key={label}>
                  <dt className="text-xs text-zinc-400">{label}</dt>
                  <dd className="mt-1.5 text-base font-semibold tabular-nums text-zinc-50">{formatPlaytime(seconds)}</dd>
                </div>
              ))}
            </dl>
            <div className="rounded-xl border border-white/10 bg-black/10 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold">每日时长</h3>
                  <p className="mt-1 text-xs text-zinc-400">
                    {view.activeDays ? `游玩 ${view.activeDays} 天 · 共 ${formatPlaytime(view.rangeTotal)}` : `近 ${range} 天暂无游玩记录`}
                  </p>
                </div>
                <div className="flex gap-1 rounded-xl bg-black/20 p-1" role="group" aria-label="选择时间范围">
                  {([7, 30] as const).map((n) => (
                    <button type="button" key={n} className={choiceClass} aria-pressed={range === n} onClick={() => setRange(n)}>
                      近 {n} 天
                    </button>
                  ))}
                </div>
              </div>
              <DailyChart key={range} days={view.days} />
            </div>
          </>
        )}
      </div>
    </ModalShell>
  );
}

function DailyChart({ days }: { days: ReturnType<typeof playtimeView>['days'] }) {
  const [selected, setSelected] = useState('');
  const current = days.find((day) => day.date === selected) ?? days.at(-1)!;
  const peak = Math.max(...days.map((day) => day.seconds));
  const unit = peak > 3600 ? 3600 : 60;
  const step = Math.max(1, Math.ceil(peak / (2 * unit)));
  const upper = 2 * step * unit;

  return (
    <div className="mt-4">
      <div className="mb-4 text-right text-xs tabular-nums text-zinc-300" aria-live="polite">
        {current.date}　<span className="font-semibold text-[var(--accent)]">{formatPlaytime(current.seconds)}</span>
      </div>
      <div className="relative mb-6 ml-14 h-36">
        {[0, 1, 2].map((index) => (
          <div key={index} className="pointer-events-none absolute w-full border-t border-white/10" style={{ bottom: `${index * 50}%` }}>
            <span className="absolute right-full -translate-y-1/2 whitespace-nowrap pr-2 text-[10px] text-zinc-400">
              {index * step}{index > 0 && (unit === 3600 ? ' 小时' : ' 分钟')}
            </span>
          </div>
        ))}
        <div className="absolute inset-0 flex">
          {days.map(({ date, seconds }, i) => (
            <button
              key={date}
              type="button"
              aria-label={`${date}，${formatPlaytime(seconds)}`}
              aria-pressed={date === current.date}
              onPointerEnter={() => setSelected(date)}
              onFocus={() => setSelected(date)}
              onClick={() => setSelected(date)}
              className="relative flex min-w-0 flex-1 items-end justify-center rounded-t-sm hover:bg-white/5 focus-visible:outline-[var(--accent)]"
            >
              {seconds > 0 && (
                <span
                  className="w-[64%] max-w-9 rounded-t-[3px] bg-[var(--accent)] transition-opacity"
                  style={{ height: `${seconds / upper * 100}%`, minHeight: 2, opacity: date === current.date ? 1 : 0.58 }}
                />
              )}
              {(days.length === 7 || i % 5 === 0 || i === days.length - 1) && (
                <span className="absolute top-full mt-2 whitespace-nowrap text-[10px] tabular-nums text-zinc-400">
                  {i === days.length - 1 ? '今天' : date.slice(5).replace('-', '/')}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

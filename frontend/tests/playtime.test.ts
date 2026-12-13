import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyPlaytimeStats, formatPlaytime, playtimeView, previewPlaytimeStats } from '../src/utils/playtime';
import { createPlaytimeRefresh, type RefreshFeedback } from '../src/utils/playtimeRefresh';

test('playtime ranges keep local dates and calendar totals independent of the chart', () => {
  const stats = emptyPlaytimeStats(new Date(2024, 2, 1, 0, 1));
  assert.equal(stats.dates[0], '2024-02-01');
  assert.equal(stats.dates.at(-2), '2024-02-29');
  assert.equal(stats.dates.at(-1), '2024-03-01');
  assert.equal(playtimeView(stats, '', 30).activeDays, 0);
  stats.games[0].dailySeconds[22] = 30;
  stats.games[0].dailySeconds[29] = 100;
  stats.games[1].dailySeconds[29] = 45;
  stats.games[0].monthSeconds = 100;
  stats.games[0].totalSeconds = 440;
  stats.games[1].monthSeconds = stats.games[1].totalSeconds = 45;
  const week = playtimeView(stats, '', 7);
  assert.equal(week.days.length, 7);
  assert.equal(week.activeDays, 1);
  assert.equal(week.today, 145);
  assert.equal(week.rangeTotal, 145);
  assert.equal(week.total, 485);
  const month = playtimeView(stats, 'Arknights', 30);
  assert.equal(month.activeDays, 2);
  assert.equal(month.rangeTotal, 130);
  assert.equal(month.month, 100);
  assert.equal(month.total, 440);
});

test('short play sessions stay distinct from days without records', () => {
  assert.equal(formatPlaytime(0), '0 分钟');
  assert.equal(formatPlaytime(59.9), '不足 1 分钟');
  assert.equal(formatPlaytime(180), '3 分钟');
  assert.equal(formatPlaytime(3600), '1 小时');
  assert.equal(formatPlaytime(3720), '1 小时 2 分');
});

test('preview totals match the dashboard for each weekday and at the start of a month', () => {
  for (let day = 1; day <= 7; day++) {
    const stats = previewPlaytimeStats(new Date(2026, 5, day)); // June 1 is a Monday.
    for (const game of stats.games) {
      const sum = game.dailySeconds.slice(-day).reduce((total, seconds) => total + seconds, 0);
      assert.equal(game.weekSeconds, sum);
      assert.equal(game.monthSeconds, sum);
      assert.equal(sum / 3600, game.gameId === 'Endfield' ? 6.8 : 4.2);
      assert.equal(game.totalSeconds / 3600, game.gameId === 'Endfield' ? 128.4 : 542);
    }
  }
});

test('manual refresh shows loading and success even when data is unchanged and immediately available', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const stats = emptyPlaytimeStats();
  const states: string[] = [];
  let calls = 0;
  const session = createPlaytimeRefresh(async () => {
    calls++;
    return stats;
  }, () => {}, ({ state }) => states.push(state));
  await session.refresh();
  assert.deepEqual(states, []);
  await session.refresh(true);
  await session.refresh(true);
  await session.refresh();
  assert.equal(calls, 2);
  assert.deepEqual(states, ['refreshing']);
  t.mock.timers.tick(450);
  assert.equal(states.at(-1), 'success');
  await session.refresh();
  assert.equal(states.at(-1), 'success');
  t.mock.timers.tick(1800);
  assert.equal(states.at(-1), 'idle');
  session.stop();
});

test('manual refresh can join a slow automatic request, surface its failure, and retry', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const feedback: RefreshFeedback[] = [];
  const deferred = Promise.withResolvers<ReturnType<typeof emptyPlaytimeStats>>();
  let calls = 0;
  const session = createPlaytimeRefresh(
    async () => ++calls === 2 ? deferred.promise : emptyPlaytimeStats(),
    () => {},
    (value) => feedback.push(value),
  );
  await session.refresh();
  const background = session.refresh();
  await session.refresh(true);
  t.mock.timers.tick(2000);
  assert.deepEqual(feedback, [{ state: 'refreshing' }]);
  assert.equal(calls, 2);
  deferred.reject(new Error('offline'));
  await background;
  assert.deepEqual(feedback.at(-1), { state: 'error', message: 'offline' });
  await session.refresh(true);
  t.mock.timers.tick(450);
  assert.equal(feedback.at(-1)?.state, 'success');
  session.stop();
  t.mock.timers.tick(5000);
  assert.equal(feedback.at(-1)?.state, 'success');
});

test('background failures keep the current chart and closing discards late results', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const feedback: string[] = [];
  let calls = 0;
  let updates = 0;
  const session = createPlaytimeRefresh(async () => {
    if (++calls === 2) throw new Error('temporary');
    return emptyPlaytimeStats();
  }, () => updates++, ({ state }) => feedback.push(state));
  await session.refresh();
  await session.refresh();
  assert.equal(updates, 1);
  assert.deepEqual(feedback, []);
  const last = session.refresh(true);
  session.refreshAfterExit();
  session.stop();
  await last;
  t.mock.timers.tick(5000);
  assert.equal(updates, 1);
  assert.equal(calls, 3);
  assert.deepEqual(feedback, ['refreshing']);
});

test('game exit during an outstanding poll queues exactly one fresh read', async () => {
  const deferred = Promise.withResolvers<ReturnType<typeof emptyPlaytimeStats>>();
  const latest = emptyPlaytimeStats();
  latest.games[0].totalSeconds = 120;
  const totals: number[] = [];
  let calls = 0;
  const session = createPlaytimeRefresh(
    () => ++calls === 1 ? deferred.promise : Promise.resolve(latest),
    (stats) => totals.push(stats.games[0].totalSeconds),
    assert.fail,
  );
  const poll = session.refresh();
  session.refreshAfterExit();
  session.refreshAfterExit();
  await session.refresh();
  assert.equal(calls, 1);
  deferred.resolve(emptyPlaytimeStats());
  await poll;
  assert.equal(calls, 2);
  assert.deepEqual(totals, [0, 120]);
  session.stop();
});

test('game exit during the manual spinner reads the final sample without restarting feedback', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const states: string[] = [];
  let updates = 0;
  const session = createPlaytimeRefresh(
    async () => emptyPlaytimeStats(), () => updates++, ({ state }) => states.push(state),
  );
  await session.refresh(true);
  session.refreshAfterExit();
  t.mock.timers.tick(449);
  assert.equal(updates, 1);
  t.mock.timers.tick(1);
  await Promise.resolve();
  assert.equal(updates, 2);
  assert.deepEqual(states, ['refreshing', 'success']);
  t.mock.timers.tick(1800);
  assert.equal(states.at(-1), 'idle');
  session.stop();
});

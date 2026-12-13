export interface PlaytimeStats {
  dates: string[];
  games: Array<{
    gameId: string;
    weekSeconds: number;
    monthSeconds: number;
    totalSeconds: number;
    dailySeconds: number[];
  }>;
}

export function emptyPlaytimeStats(now = new Date()): PlaytimeStats {
  // Use the local calendar, including days when the UTC date differs.
  const dates = Array.from({ length: 30 }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29 + i);
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map((part) => String(part).padStart(2, '0')).join('-');
  });
  return {
    dates,
    games: ['Arknights', 'Endfield'].map((gameId) => ({
      gameId, weekSeconds: 0, monthSeconds: 0, totalSeconds: 0,
      dailySeconds: dates.map(() => 0),
    })),
  };
}

// Browser preview only. Match the sample totals shown in the preview dashboard.
export function previewPlaytimeStats(now = new Date()): PlaytimeStats {
  const stats = emptyPlaytimeStats(now);
  const weekDays = ((now.getDay() + 6) % 7) + 1;
  for (const game of stats.games) {
    const endfield = game.gameId === 'Endfield';
    const pattern = endfield ? [57, 0, 71, 36, 40, 114, 90] : [24, 38, 0, 44, 53, 38, 55];
    game.weekSeconds = (endfield ? 408 : 252) * 60;
    game.totalSeconds = (endfield ? 128.4 : 542) * 3600;
    // Include one extra day in case the current month has 31 days.
    const days = Array.from({ length: 31 }, (_, i) => pattern[(i + weekDays + 4) % 7] * 60);
    const weight = days.slice(-weekDays).reduce((sum, seconds) => sum + seconds, 0);
    let remaining = game.weekSeconds;
    for (let i = days.length - weekDays; i < days.length; i++) {
      days[i] = i === days.length - 1 ? remaining : Math.round(days[i] * game.weekSeconds / weight);
      remaining -= days[i];
    }
    game.monthSeconds = days.slice(-now.getDate()).reduce((sum, seconds) => sum + seconds, 0);
    game.dailySeconds = days.slice(-30);
  }
  return stats;
}

export function playtimeView(stats: PlaytimeStats, gameId: string, range: 7 | 30) {
  const games = stats.games.filter((game) => !gameId || game.gameId === gameId);
  const days = stats.dates.map((date, index) => ({
    date,
    seconds: games.reduce((sum, game) => sum + game.dailySeconds[index], 0),
  })).slice(-range);
  return {
    days,
    today: days.at(-1)?.seconds ?? 0,
    week: games.reduce((sum, game) => sum + game.weekSeconds, 0),
    month: games.reduce((sum, game) => sum + game.monthSeconds, 0),
    total: games.reduce((sum, game) => sum + game.totalSeconds, 0),
    activeDays: days.filter((day) => day.seconds > 0).length,
    rangeTotal: days.reduce((sum, day) => sum + day.seconds, 0),
  };
}

export function formatPlaytime(seconds: number): string {
  if (seconds <= 0) return '0 分钟';
  if (seconds < 60) return '不足 1 分钟';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} 分钟`;
  const remainder = minutes % 60;
  return `${Math.floor(minutes / 60)} 小时${remainder ? ` ${remainder} 分` : ''}`;
}

using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using XelLauncher.Helpers;

namespace TalosLauncher.Core.Services;

internal sealed record PlaytimeStats(string[] Dates, GamePlaytimeStats[] Games);
internal sealed record GamePlaytimeStats(
    string GameId, double WeekSeconds, double MonthSeconds, double TotalSeconds, double[] DailySeconds);

internal static class PlaytimeService
{
    private const int TrendDays = 30;

    internal static PlaytimeStats GetStats() =>
        Summarize(GamePlaytime.Snapshot(), DateOnly.FromDateTime(DateTime.Today));

    internal static PlaytimeStats Summarize(Dictionary<string, Dictionary<string, double>> data, DateOnly today)
    {
        var start = today.AddDays(1 - TrendDays);
        var dates = Enumerable.Range(0, TrendDays)
            .Select(i => start.AddDays(i).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture))
            .ToArray();

        // GamePlaytime.Track already merges channels by GameId. Never add the
        // same dictionary once per configured channel or depend on the sidebar.
        var games = GameChannelCatalog.Channels.Select(channel => channel.GameId)
            .Distinct()
            .Select(gameId =>
            {
                var daily = new double[TrendDays];
                var totals = GamePlaytime.Calculate(data.GetValueOrDefault(gameId), today, daily);
                return new GamePlaytimeStats(gameId, totals.Week, totals.Month, totals.Total, daily);
            }).ToArray();
        return new PlaytimeStats(dates, games);
    }
}

using System;
using System.Collections.Generic;
using System.Linq;
using TalosLauncher.Core.Services;
using XelLauncher.Helpers;
using Xunit;

namespace TalosLauncher.Core.Tests;

public class PlaytimeStatsTests
{
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public void ExitIsSettledOnceAtActualTimeEvenIfTimerOrStatsReadWins(bool timerFirst)
    {
        var start = new DateTime(2026, 12, 31, 23, 59, 57);
        var samples = new List<(bool Running, DateTime At)>();
        var sessions = new GamePlaytime.Sessions((_, running, time) => samples.Add((running, time)));
        var releases = 0;
        DateTime? exit = null;
        var tick = sessions.Start(42, "Endfield", start, () => exit, () => releases++);
        exit = start.AddSeconds(2.25);
        if (timerFirst) tick(start.AddSeconds(5));
        sessions.Collect(start.AddSeconds(6)); // Stats snapshot or process watcher.
        tick(start.AddSeconds(10)); // Already queued before disposal.
        sessions.Collect(start.AddSeconds(11), stopTracking: true);

        Assert.Equal(new[] { (true, start), (false, exit.Value) }, samples);
        Assert.Equal(1, releases);
    }

    [Fact]
    public void OverlappingChannelsSettleAtLastExitRegardlessOfNotificationOrder()
    {
        var start = new DateTime(2026, 10, 10);
        var ends = new List<(string Game, DateTime End)>();
        var sessions = new GamePlaytime.Sessions((game, running, time) =>
        {
            if (!running) ends.Add((game, time));
        });
        DateTime? first = null, second = null, third = null;
        sessions.Start(1, "Arknights", start, () => first, () => { });
        sessions.Start(2, "Arknights", start.AddSeconds(1), () => second, () => { });
        sessions.Start(3, "Arknights", start.AddSeconds(2), () => third, () => { });
        sessions.Start(4, "Endfield", start.AddSeconds(3), () => null, () => { });

        first = start.AddSeconds(4);
        sessions.Collect(start.AddSeconds(5));
        Assert.Empty(ends);
        second = start.AddSeconds(7);
        third = start.AddSeconds(6);
        sessions.Collect(start.AddSeconds(8));
        sessions.Collect(start.AddSeconds(9), stopTracking: true);
        Assert.Equal(new[] { ("Arknights", second.Value), ("Endfield", start.AddSeconds(9)) }, ends);
    }

    [Fact]
    public void RelaunchWithReusedPidDoesNotCountGapOrAcceptPreviousTimer()
    {
        var start = new DateTime(2026, 10, 10);
        var samples = new List<(bool Running, DateTime At)>();
        var sessions = new GamePlaytime.Sessions((_, running, time) => samples.Add((running, time)));
        DateTime? exit = null;
        var oldTick = sessions.Start(1, "Arknights", start, () => exit, () => { });
        exit = start.AddSeconds(2);
        var next = start.AddSeconds(4);
        var newTick = sessions.Start(1, "Arknights", next, () => null, () => { });
        oldTick(start.AddSeconds(5));
        newTick(next.AddSeconds(5));
        sessions.Collect(next.AddSeconds(6), stopTracking: true);
        Assert.Equal(new[]
        {
            (true, start), (false, exit.Value), (true, next),
            (true, next.AddSeconds(5)), (false, next.AddSeconds(6))
        }, samples);
    }

    [Fact]
    public void SundayIncludesMondayAcrossYearBoundaryButMonthStartsOnJanuaryFirst()
    {
        var stats = PlaytimeService.Summarize(new()
        {
            ["Arknights"] = new()
            {
                ["2026-12-04"] = 100,
                ["2026-12-05"] = 80,
                ["2026-12-27"] = 50,
                ["2026-12-28"] = 20,
                ["2027-01-01"] = 10,
                ["2027-01-03"] = 0.5,
                ["2027-01-04"] = 200,
                ["not a day"] = 500,
                ["2027-01-02"] = double.NaN
            },
            ["Endfield"] = new() { ["2027-01-03"] = 90 }
        }, new DateOnly(2027, 1, 3));

        Assert.Equal(30, stats.Dates.Length);
        Assert.Equal("2026-12-05", stats.Dates[0]);
        Assert.Equal("2027-01-03", stats.Dates[^1]);
        var game = Assert.Single(stats.Games, game => game.GameId == "Arknights");
        Assert.Equal(260.5, game.TotalSeconds);
        Assert.Equal(30.5, game.WeekSeconds);
        Assert.Equal(10.5, game.MonthSeconds);
        Assert.Equal(160.5, game.DailySeconds.Sum());
        Assert.Equal(80, game.DailySeconds[0]);
        Assert.Equal(0, game.DailySeconds[^2]);
        Assert.Equal(0.5, game.DailySeconds[^1]);
        Assert.Equal(90, Assert.Single(stats.Games, g => g.GameId == "Endfield").TotalSeconds);
    }

    [Fact]
    public void FullCalendarMonthIncludesDayOutsideTrendAndEmptyGamesStayEmpty()
    {
        var stats = PlaytimeService.Summarize(new()
        {
            ["Endfield"] = new() { ["2026-08-01"] = 100, ["2026-08-30"] = 10 }
        }, new DateOnly(2026, 8, 31));
        var endfield = Assert.Single(stats.Games, g => g.GameId == "Endfield");
        Assert.Equal(110, endfield.MonthSeconds);
        Assert.Equal(0, endfield.WeekSeconds);
        Assert.Equal(10, endfield.DailySeconds.Sum());
        var arknights = Assert.Single(stats.Games, g => g.GameId == "Arknights");
        Assert.Equal(0, arknights.TotalSeconds);
        Assert.All(arknights.DailySeconds, value => Assert.Equal(0, value));
    }
}

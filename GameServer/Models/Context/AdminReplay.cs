using GameServer.Models.Enums;

namespace GameServer.Models.Context;

public sealed class AdminGameLogList
{
    public bool LoggingEnabled { get; init; }
    public List<AdminGameLogSummary> Games { get; init; } = [];
}

public sealed class AdminGameLogSummary
{
    public required string GameId { get; init; }
    public required string RoomCode { get; init; }
    public DateTimeOffset StartedAt { get; init; }
    public DateTimeOffset LastEventAt { get; init; }
    public GameMode GameMode { get; init; }
    public List<AdminGamePlayerSummary> Players { get; init; } = [];
    public bool Finished { get; init; }
    public Dictionary<string, int>? FinalScores { get; init; }
    public List<string>? WinningTeams { get; init; }
}

public sealed class AdminGameReplay
{
    public required string GameId { get; init; }
    public required string RoomCode { get; init; }
    public GameMode GameMode { get; init; }
    public List<AdminReplayFrame> Frames { get; init; } = [];
}

public sealed class AdminReplayFrame
{
    public DateTimeOffset Ts { get; init; }
    public required string EventType { get; init; }
    public int RoundIdx { get; init; }
    public int StepIdx { get; init; }
    public required string Caption { get; init; }
    public string? LeaderConnectionId { get; init; }
    public required AdminSpectatorContext Spectator { get; init; }
    /// <summary>Team name to match totals after each finished round, oldest first.</summary>
    public Dictionary<string, List<int>> ScoreHistory { get; init; } = [];
}

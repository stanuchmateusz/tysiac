namespace GameServer.Models.Telemetry;

/// <summary>JSONL event shapes for ML datasets (oracle = full information).</summary>
public static class GameLogSchema
{
    public const int Version = 1;
}

public sealed record GameLogEvent
{
    public int SchemaVersion { get; init; } = GameLogSchema.Version;
    public string EventType { get; init; } = "";
    public DateTimeOffset Ts { get; init; } = DateTimeOffset.UtcNow;

    public string GameId { get; init; } = "";
    public string RoomCode { get; init; } = "";
    public int RoundIdx { get; init; }
    public int StepIdx { get; init; }

    public string GameMode { get; init; } = "";
    public bool AllowRaise { get; init; }
    public bool UnlimitedWin { get; init; }

    /// <summary>Who produced the decision: "search" (rollout teacher), "heuristic", or null for live games.</summary>
    public string? Source { get; init; }
    public string? Phase { get; init; }
    public ActorSnapshot? Actor { get; init; }
    public DecisionAction? Action { get; init; }
    public List<string>? LegalActions { get; init; }
    public OracleState? Oracle { get; init; }
    public TrickOutcome? Trick { get; init; }
    public RoundOutcome? Round { get; init; }
    public GameOutcome? Game { get; init; }
}

public sealed record ActorSnapshot
{
    public string PlayerId { get; init; } = "";
    public int Seat { get; init; }
    public string? Team { get; init; }
    public bool IsBot { get; init; }
}

public sealed record DecisionAction
{
    public string Type { get; init; } = ""; // Bid | Pass | GiveCard | PlayCard
    public int? Bid { get; init; }
    public string? Card { get; init; }
    public int? TargetSeat { get; init; }
}

public sealed record SeatHand
{
    public int Seat { get; init; }
    public string PlayerId { get; init; } = "";
    public string? Nickname { get; init; }
    public string? Team { get; init; }
    public bool IsBot { get; init; }
    public List<string> Hand { get; init; } = [];
}

public sealed record OracleState
{
    public List<SeatHand> Seats { get; init; } = [];
    public List<string> CardsOnTable { get; init; } = [];
    public List<int> TableSeats { get; init; } = [];
    public string? Trump { get; init; }
    public string? QueuedTrump { get; init; }
    public int CurrentBet { get; init; }
    public int? BidWinnerSeat { get; init; }
    public List<int> PassedSeats { get; init; } = [];
    public List<int> TurnQueueSeats { get; init; } = [];
    public List<string> Musik { get; init; } = [];
    public Dictionary<string, int> TeamRoundPoints { get; init; } = new();
    public Dictionary<string, int> TeamTotalScores { get; init; } = new();
    public List<MeldSnapshot> Melds { get; init; } = [];
}

public sealed record MeldSnapshot
{
    public string Suit { get; init; } = "";
    public string Team { get; init; } = "";
}

public sealed record TrickOutcome
{
    public int WinnerSeat { get; init; }
    public string WinnerPlayerId { get; init; } = "";
    public int Points { get; init; }
    public List<string> Cards { get; init; } = [];
}

public sealed record RoundOutcome
{
    public Dictionary<string, int> TeamRoundPoints { get; init; } = new();
    public Dictionary<string, int> TeamScoreAfter { get; init; } = new();
    public Dictionary<string, int> TeamScoreDelta { get; init; } = new();
    public int Bid { get; init; }
    public int? BidWinnerSeat { get; init; }
    public bool GameOver { get; init; }
}

public sealed record GameOutcome
{
    public Dictionary<string, int> FinalScores { get; init; } = new();
    public List<string> WinningTeams { get; init; } = [];
}

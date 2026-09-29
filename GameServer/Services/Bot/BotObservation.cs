using GameServer.Models.Telemetry;

namespace GameServer.Services.Bot;

/// <summary>
/// What a bot is allowed to know when deciding: its own hand plus public information.
/// Same JSON shape as observations rebuilt from game-logs in ml/tysiac_ml/logs.py.
/// </summary>
public sealed record BotObservation
{
    public string Phase { get; init; } = "";
    public string GameMode { get; init; } = "";
    public int NumSeats { get; init; }
    public int Seat { get; init; }
    public List<string?> SeatTeams { get; init; } = [];
    public List<string> Hand { get; init; } = [];
    public List<string> CardsOnTable { get; init; } = [];
    public List<int> TableSeats { get; init; } = [];
    public List<PlayedCardObservation> PlayedCards { get; init; } = [];
    public List<GivenCardObservation> GivenCards { get; init; } = [];
    public string? Trump { get; init; }
    public string? QueuedTrump { get; init; }
    public int CurrentBet { get; init; }
    public int? BidWinnerSeat { get; init; }
    public List<int> PassedSeats { get; init; } = [];
    public Dictionary<string, int> TeamRoundPoints { get; init; } = new();
    public Dictionary<string, int> TeamTotalScores { get; init; } = new();
    public List<MeldSnapshot> Melds { get; init; } = [];
    public List<string> LegalActions { get; init; } = [];
}

public sealed record PlayedCardObservation
{
    public int Seat { get; init; }
    public string Card { get; init; } = "";
}

public sealed record GivenCardObservation
{
    public string Card { get; init; } = "";
    public int TargetSeat { get; init; }
}

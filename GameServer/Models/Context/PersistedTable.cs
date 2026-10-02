using GameServer.Models.Enums;

namespace GameServer.Models.Context;

public sealed class PersistedTable
{
    public string RoomCode { get; set; } = "";
    public string GameId { get; set; } = "";
    public bool IsPublic { get; set; }
    public GamePhase Phase { get; set; }
    public int RoundIdx { get; set; }
    public int StepIdx { get; set; }
    public bool UnlimitedWin { get; set; }
    public bool AllowRaise { get; set; }
    public GameMode GameMode { get; set; }
    public List<PersistedSeat> Players { get; set; } = [];
    public List<string> DeckTopFirst { get; set; } = [];
    public List<string> Table { get; set; } = [];
    public List<int> TurnQueue { get; set; } = [];
    public List<int> OriginalTurnQueue { get; set; } = [];
    public int Bet { get; set; }
    public CardSuit? Trump { get; set; }
    public CardSuit? QueuedTrump { get; set; }
    public int BidWinnerSeat { get; set; }
    public List<string> Musik { get; set; } = [];
    public List<int> PassedSeats { get; set; } = [];
    public Dictionary<string, int[]> ScoresTopFirst { get; set; } = new();
    public Dictionary<string, int> RoundPoints { get; set; } = new();
    public Dictionary<string, bool> TeamWonAnyTake { get; set; } = new();
    public int CardsPlayed { get; set; }
    public List<PersistedPlayed> Played { get; set; } = [];
    public List<PersistedGiven> Given { get; set; } = [];
    public List<PersistedMeld> Melds { get; set; } = [];
}

public sealed class PersistedSeat
{
    public int Seat { get; set; }
    public string PlayerId { get; set; } = "";
    public string Nickname { get; set; } = "";
    public string? Avatar { get; set; }
    public bool IsBot { get; set; }
    public Team? Team { get; set; }
    public List<string> Hand { get; set; } = [];
}

public sealed class PersistedPlayed
{
    public int Seat { get; set; }
    public string Card { get; set; } = "";
}

public sealed class PersistedGiven
{
    public int From { get; set; }
    public int To { get; set; }
    public string Card { get; set; } = "";
}

public sealed class PersistedMeld
{
    public CardSuit Suit { get; set; }
    public Team Team { get; set; }
}

using GameServer.Models;
using GameServer.Models.Enums;

namespace GameServer.Models.Context;

public class AdminSpectatorPlayerView
{
    public required IPlayerBase Player { get; set; }
    public List<ICard> Hand { get; set; } = [];
    public int HandCount { get; set; }
    public Team? Team { get; set; }
    public Stack<int> Score { get; set; } = new();
}

public class AdminSpectatorContext
{
    public required GameContext GameCtx { get; set; }
    public List<AdminSpectatorPlayerView> Players { get; set; } = [];
    public List<ICard>? RemainingDeck { get; set; }
    public Dictionary<Team, int> TeamRoundScores { get; set; } = new();
}

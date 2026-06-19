using GameServer.Models.Enums;

namespace GameServer.Models.Context;

public class AdminGamePlayerSummary
{
    public required string Nickname { get; set; }
    public bool IsBot { get; set; }
    public Team? Team { get; set; }
}

public class AdminGameSummary
{
    public required string Code { get; set; }
    public GameMode GameMode { get; set; }
    public GamePhase GamePhase { get; set; }
    public int PlayerCount { get; set; }
    public int HumanCount { get; set; }
    public int DisconnectedCount { get; set; }
    public List<AdminGamePlayerSummary> Players { get; set; } = [];
}

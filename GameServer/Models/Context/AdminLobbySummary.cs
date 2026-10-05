using GameServer.Models.Enums;

namespace GameServer.Models.Context;

public class AdminLobbyPlayerSummary
{
    public required string Nickname { get; set; }
    public bool IsBot { get; set; }
}

public class AdminLobbySummary
{
    public required string Code { get; set; }
    public required string HostNickname { get; set; }
    public int PlayerCount { get; set; }
    public int MaxPlayers { get; set; }
    public GameMode GameMode { get; set; }
    public bool AllowRaise { get; set; }
    public bool UnlimitedWin { get; set; }
    public bool IsPublic { get; set; }
    public int Team1Count { get; set; }
    public int Team2Count { get; set; }
    public bool HasPassword { get; set; }
    public List<AdminLobbyPlayerSummary> Players { get; set; } = [];
}

namespace GameServer.Models;

public sealed class FinishedSeatDraft
{
    public required string PlayerId { get; init; }
    public required string Nickname { get; init; }
    public required string Team { get; init; }
    public int FinalScore { get; init; }
    public bool IsWinner { get; init; }
    public bool IsBot { get; init; }
    public int Seat { get; init; }
}

public sealed class FinishedMatchDraft
{
    public required string GameId { get; init; }
    public required string RoomCode { get; init; }
    public required string GameMode { get; init; }
    public required List<FinishedSeatDraft> Seats { get; init; }
}

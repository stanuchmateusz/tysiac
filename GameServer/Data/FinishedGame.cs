namespace GameServer.Data;

public class FinishedGame
{
    public Guid Id { get; set; }
    public string GameId { get; set; } = "";
    public string RoomCode { get; set; } = "";
    public string GameMode { get; set; } = "";
    public DateTimeOffset EndedAt { get; set; }
    public List<FinishedGameSeat> Seats { get; set; } = [];
}

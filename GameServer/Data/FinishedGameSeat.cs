namespace GameServer.Data;

public class FinishedGameSeat
{
    public Guid Id { get; set; }
    public Guid FinishedGameId { get; set; }
    public Guid? UserId { get; set; }
    public string PlayerId { get; set; } = "";
    public string Nickname { get; set; } = "";
    public string Team { get; set; } = "";
    public int FinalScore { get; set; }
    public bool IsWinner { get; set; }
    public bool IsBot { get; set; }
    public int Seat { get; set; }
    public FinishedGame Game { get; set; } = null!;
    public UserAccount? User { get; set; }
}

public interface IGameSettings
{
    public bool UnlimitedWin { get; set; }
    public bool AllowRaise { get; set; }
    public GameServer.Models.Enums.GameMode GameMode { get; set; }
}
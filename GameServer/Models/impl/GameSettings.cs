public class GameSettings : IGameSettings
{
    public bool UnlimitedWin { get; set; }
    public bool AllowRaise { get; set; }
    public GameServer.Models.Enums.GameMode GameMode { get; set; }

    public GameSettings()
    {
        UnlimitedWin = false;
        AllowRaise = true;
        GameMode = GameServer.Models.Enums.GameMode.Siadany;
    }
}
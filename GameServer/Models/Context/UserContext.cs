using GameServer.Models.Enums;

namespace GameServer.Models.Context;

public class UserContext
{
    public IPlayerBase Me { get; set; }
    public List<IPlayerBase> OtherPlayers { get; set; }
    public List<int> OtherPlayersCards { get; set; }
    public List<ICard> Hand { get; }
    public Team MyTeam { get; }
    public Stack<int> MyTeamScore { get; }
    public Stack<int> OpponentScore { get; }
    public List<Stack<int>> OtherPlayersScores { get; } // Individual scores for each other player (Standard mode)
    public int MyTeamRoundScore { get; }
    public int OpponentRoundScore { get; }

    public UserContext(
        IPlayer me,
        List<IPlayer> otherPlayers,
        Team myTeam,
        Stack<int> myTeamScore,
        Stack<int> opponentScore,
        List<Stack<int>> otherPlayersScores,
        int myTeamRoundScore,
        int opponentRoundScore)
    {
        Me = me;
        OtherPlayers = otherPlayers.Cast<IPlayerBase>().ToList();
        OtherPlayersCards = otherPlayers.Select(p => p.Hand.Count).ToList();
        Hand = me.Hand;
        MyTeam = myTeam;
        MyTeamScore = myTeamScore;
        OpponentScore = opponentScore;
        OtherPlayersScores = otherPlayersScores;
        MyTeamRoundScore = myTeamRoundScore;
        OpponentRoundScore = opponentRoundScore;
    }
}
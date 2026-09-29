using GameServer.Models.Enums;

namespace GameServer.Models;

public class Round
{
    public int CurrentBet = 100;

    public Queue<IPlayer> OrginalTurnQueue = new();
    public Queue<IPlayer> TurnQueue = new();

    public List<ICard> CurrentCardsOnTable { get; } = [];
    public CardSuit? TrumpSuit { get; set; }
    public IPlayer CurrentBidWinner { get; set; }
    public CardSuit? QueuedTrumpSuit { get; set; }
    public List<Tuple<CardSuit, Team>> SuitToTeam { get; set; } = new List<Tuple<CardSuit, Team>>();

    public Dictionary<Team, bool> TeamWonAnyTake { get; set; } = new();
    public Dictionary<Team, int> TeamPoints { get; set; } = new();
    public int CardsPlayedInRound { get; set; }
    public List<ICard> Musik = [];
    public HashSet<IPlayer> Pass = [];
    public List<(IPlayer Player, ICard Card)> PlayedCards { get; } = [];
    public List<(IPlayer From, IPlayer To, ICard Card)> GivenCards { get; } = [];

}
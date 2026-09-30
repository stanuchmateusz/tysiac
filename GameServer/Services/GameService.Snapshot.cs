using GameServer.Models;
using GameServer.Models.Enums;

namespace GameServer.Services;

/// <summary>Mutable state needed to rewind a game during rollout search. Card objects are the same instances.</summary>
public sealed class GameSnapshot
{
    internal GamePhase Phase { get; init; }
    internal int RoundIndex { get; init; }
    internal int StepIndex { get; init; }
    internal List<ICard>[] Hands { get; init; } = [];
    internal List<ICard> DeckTopFirst { get; init; } = [];
    internal RoundData Round { get; init; } = new();
    internal Dictionary<Team, int[]> ScoresTopFirst { get; init; } = new();
}

internal sealed class RoundData
{
    public int CurrentBet;
    public List<IPlayer> TurnQueue = [];
    public List<IPlayer> OriginalTurnQueue = [];
    public List<ICard> Table = [];
    public CardSuit? Trump;
    public IPlayer BidWinner = null!;
    public CardSuit? QueuedTrump;
    public List<Tuple<CardSuit, Team>> SuitToTeam = [];
    public Dictionary<Team, bool> TeamWonAnyTake = new();
    public Dictionary<Team, int> TeamPoints = new();
    public int CardsPlayed;
    public List<ICard> Musik = [];
    public List<IPlayer> Pass = [];
    public List<(IPlayer Player, ICard Card)> Played = [];
    public List<(IPlayer From, IPlayer To, ICard Card)> Given = [];
}

public partial class GameService
{
    public int RoundIndex => _roundIdx;

    public IPlayer? PeekCurrentPlayer() =>
        Round.TurnQueue.Count == 0 ? null : Round.TurnQueue.Peek();

    public void SuspendLogging(bool suspend) => _logSuspended = suspend;

    public void SetLogSource(string? source) => _logSource = source;

    public int ActingTeamScoreDelta(IPlayer player)
    {
        if (player.Team == null)
            throw new ArgumentException("Team must be set");
        return GetScoreDelta(_teamScores[player.Team.Value]);
    }

    public IReadOnlyDictionary<Team, int> TeamTotals =>
        _teamScores.ToDictionary(kv => kv.Key, kv => kv.Value.Peek());

    /// <summary>Stable description of the rules state. Used to check that search restores the game it searched from.</summary>
    public string DescribeState()
    {
        var hands = string.Join(" | ", _orderedPlayers.Select(p => string.Join(",", p.Hand.Select(c => c.ShortName))));
        var musik = string.Join(",", Round.Musik.Select(c => c.ShortName));
        var table = string.Join(",", Round.CurrentCardsOnTable.Select(c => c.ShortName));
        var queue = string.Join(",", Round.TurnQueue.Select(SeatOf));
        var scores = string.Join(",", _teams.Distinct().Select(t => $"{t}:{_teamScores[t].Peek()}"));
        var roundPoints = string.Join(",", Round.TeamPoints.OrderBy(kv => kv.Key).Select(kv => $"{kv.Key}:{kv.Value}"));
        return string.Join(";",
            CurrentPhase,
            _roundIdx,
            Round.CurrentBet,
            Round.TrumpSuit,
            Round.QueuedTrumpSuit,
            SeatOf(Round.CurrentBidWinner),
            hands,
            musik,
            table,
            queue,
            scores,
            roundPoints,
            Round.Pass.Count,
            Round.PlayedCards.Count,
            Round.GivenCards.Count);
    }

    public GameSnapshot CaptureState()
    {
        return new GameSnapshot
        {
            Phase = CurrentPhase,
            RoundIndex = _roundIdx,
            StepIndex = _stepIdx,
            Hands = _orderedPlayers.Select(p => p.Hand.ToList()).ToArray(),
            DeckTopFirst = _deck.ToList(),
            ScoresTopFirst = _teamScores.ToDictionary(kv => kv.Key, kv => kv.Value.ToArray()),
            Round = new RoundData
            {
                CurrentBet = Round.CurrentBet,
                TurnQueue = Round.TurnQueue.ToList(),
                OriginalTurnQueue = Round.OrginalTurnQueue.ToList(),
                Table = Round.CurrentCardsOnTable.ToList(),
                Trump = Round.TrumpSuit,
                BidWinner = Round.CurrentBidWinner,
                QueuedTrump = Round.QueuedTrumpSuit,
                SuitToTeam = Round.SuitToTeam.ToList(),
                TeamWonAnyTake = new Dictionary<Team, bool>(Round.TeamWonAnyTake),
                TeamPoints = new Dictionary<Team, int>(Round.TeamPoints),
                CardsPlayed = Round.CardsPlayedInRound,
                Musik = Round.Musik.ToList(),
                Pass = Round.Pass.ToList(),
                Played = Round.PlayedCards.ToList(),
                Given = Round.GivenCards.ToList()
            }
        };
    }

    public void RestoreState(GameSnapshot snapshot)
    {
        CurrentPhase = snapshot.Phase;
        _roundIdx = snapshot.RoundIndex;
        _stepIdx = snapshot.StepIndex;

        for (var i = 0; i < _orderedPlayers.Count; i++)
        {
            _orderedPlayers[i].Hand.Clear();
            _orderedPlayers[i].Hand.AddRange(snapshot.Hands[i]);
        }

        _deck.Clear();
        for (var i = snapshot.DeckTopFirst.Count - 1; i >= 0; i--)
            _deck.Push(snapshot.DeckTopFirst[i]);

        foreach (var (team, topFirst) in snapshot.ScoresTopFirst)
        {
            var stack = new Stack<int>();
            for (var i = topFirst.Length - 1; i >= 0; i--)
                stack.Push(topFirst[i]);
            _teamScores[team] = stack;
        }

        var data = snapshot.Round;
        var round = new Round
        {
            CurrentBet = data.CurrentBet,
            TurnQueue = new Queue<IPlayer>(data.TurnQueue),
            OrginalTurnQueue = new Queue<IPlayer>(data.OriginalTurnQueue),
            TrumpSuit = data.Trump,
            CurrentBidWinner = data.BidWinner,
            QueuedTrumpSuit = data.QueuedTrump,
            SuitToTeam = data.SuitToTeam.ToList(),
            TeamWonAnyTake = new Dictionary<Team, bool>(data.TeamWonAnyTake),
            TeamPoints = new Dictionary<Team, int>(data.TeamPoints),
            CardsPlayedInRound = data.CardsPlayed,
            Musik = data.Musik.ToList(),
            Pass = data.Pass.ToHashSet()
        };
        round.CurrentCardsOnTable.AddRange(data.Table);
        round.PlayedCards.AddRange(data.Played);
        round.GivenCards.AddRange(data.Given);
        Round = round;
    }

    /// <summary>
    /// Shuffles cards the acting player cannot see, keeping their hand, the table, cards already played,
    /// and cards they personally gave. Hand sizes and the musik size stay the same.
    /// </summary>
    public void DeterminizeHiddenCards(IPlayer actor, Random rng)
    {
        var locked = _orderedPlayers.ToDictionary(p => p, _ => new List<ICard>());
        locked[actor] = actor.Hand.ToList();

        foreach (var (from, to, card) in Round.GivenCards)
        {
            if (from == actor && to != actor && to.Hand.Contains(card) && !locked[to].Contains(card))
                locked[to].Add(card);
        }

        var hidden = new List<ICard>();
        foreach (var player in _orderedPlayers)
        {
            if (player == actor)
                continue;
            foreach (var card in player.Hand)
            {
                if (!locked[player].Contains(card))
                    hidden.Add(card);
            }
        }
        hidden.AddRange(Round.Musik);
        Shuffle(hidden, rng);

        var cursor = 0;
        foreach (var player in _orderedPlayers)
        {
            if (player == actor)
                continue;
            var keep = locked[player];
            var need = player.Hand.Count - keep.Count;
            if (need < 0 || cursor + need > hidden.Count)
                throw new InvalidOperationException("Determinization lost track of cards");
            player.Hand.Clear();
            player.Hand.AddRange(keep);
            for (var i = 0; i < need; i++)
                player.Hand.Add(hidden[cursor++]);
        }

        var musikCount = Round.Musik.Count;
        if (hidden.Count - cursor != musikCount)
            throw new InvalidOperationException("Determinization changed the musik size");
        Round.Musik.Clear();
        for (var i = 0; i < musikCount; i++)
            Round.Musik.Add(hidden[cursor++]);
    }

    private static void Shuffle(List<ICard> cards, Random rng)
    {
        for (var n = cards.Count - 1; n > 0; n--)
        {
            var k = rng.Next(n + 1);
            (cards[n], cards[k]) = (cards[k], cards[n]);
        }
    }
}

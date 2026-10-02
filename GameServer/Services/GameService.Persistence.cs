using GameServer.Models;
using GameServer.Models.Context;
using GameServer.Models.Enums;
using GameServer.Models.impl;

namespace GameServer.Services;

public partial class GameService
{
    public PersistedTable ExportPersisted()
    {
        return new PersistedTable
        {
            RoomCode = RoomCode,
            GameId = _gameId,
            IsPublic = IsPublic,
            Phase = CurrentPhase,
            RoundIdx = _roundIdx,
            StepIdx = _stepIdx,
            UnlimitedWin = settings.UnlimitedWin,
            AllowRaise = settings.AllowRaise,
            GameMode = settings.GameMode,
            Players = _orderedPlayers.Select((player, seat) => new PersistedSeat
            {
                Seat = seat,
                PlayerId = player.Id,
                Nickname = player.Nickname,
                Avatar = player.Avatar,
                IsBot = player.IsBot,
                Team = player.Team,
                Hand = player.Hand.Select(card => card.ShortName).ToList()
            }).ToList(),
            DeckTopFirst = _deck.Select(card => card.ShortName).ToList(),
            Table = Round.CurrentCardsOnTable.Select(card => card.ShortName).ToList(),
            TurnQueue = Round.TurnQueue.Select(SeatOf).ToList(),
            OriginalTurnQueue = Round.OrginalTurnQueue.Select(SeatOf).ToList(),
            Bet = Round.CurrentBet,
            Trump = Round.TrumpSuit,
            QueuedTrump = Round.QueuedTrumpSuit,
            BidWinnerSeat = Round.CurrentBidWinner == null ? 0 : SeatOf(Round.CurrentBidWinner),
            Musik = Round.Musik.Select(card => card.ShortName).ToList(),
            PassedSeats = Round.Pass.Select(SeatOf).Where(seat => seat >= 0).ToList(),
            ScoresTopFirst = _teamScores.ToDictionary(kv => kv.Key.ToString(), kv => kv.Value.ToArray()),
            RoundPoints = Round.TeamPoints.ToDictionary(kv => kv.Key.ToString(), kv => kv.Value),
            TeamWonAnyTake = Round.TeamWonAnyTake.ToDictionary(kv => kv.Key.ToString(), kv => kv.Value),
            CardsPlayed = Round.CardsPlayedInRound,
            Played = Round.PlayedCards.Select(played => new PersistedPlayed
            {
                Seat = SeatOf(played.Player),
                Card = played.Card.ShortName
            }).ToList(),
            Given = Round.GivenCards.Select(given => new PersistedGiven
            {
                From = SeatOf(given.From),
                To = SeatOf(given.To),
                Card = given.Card.ShortName
            }).ToList(),
            Melds = Round.SuitToTeam.Select(meld => new PersistedMeld
            {
                Suit = meld.Item1,
                Team = meld.Item2
            }).ToList()
        };
    }

    public static GameService FromPersisted(PersistedTable saved, GameTrajectoryLogger? logger)
    {
        var players = saved.Players.OrderBy(seat => seat.Seat).Select(RestorePlayer).ToList();
        var settings = new GameSettings
        {
            UnlimitedWin = saved.UnlimitedWin,
            AllowRaise = saved.AllowRaise,
            GameMode = saved.GameMode
        };

        List<IPlayer> team1 = [];
        List<IPlayer> team2 = [];
        if (settings.GameMode == GameMode.Siadany)
        {
            team1 = players.Where(player => player.Team == Team.Team1).ToList();
            team2 = players.Where(player => player.Team == Team.Team2).ToList();
        }

        var lobby = new LobbyContext(saved.RoomCode, players, team1, team2, settings)
        {
            IsPublic = saved.IsPublic
        };
        var game = new GameService(lobby, logger);
        game.ApplyPersisted(saved);
        return game;
    }

    private void ApplyPersisted(PersistedTable saved)
    {
        _gameId = string.IsNullOrWhiteSpace(saved.GameId) ? _gameId : saved.GameId;
        IsPublic = saved.IsPublic;
        CurrentPhase = saved.Phase;
        _roundIdx = saved.RoundIdx;
        _stepIdx = saved.StepIdx;

        foreach (var seat in saved.Players)
        {
            if (seat.Seat < 0 || seat.Seat >= _orderedPlayers.Count)
                continue;
            var player = _orderedPlayers[seat.Seat];
            player.Hand.Clear();
            player.Hand.AddRange(ParseCards(seat.Hand));
            player.Team = seat.Team;
        }

        _deck.Clear();
        var deck = ParseCards(saved.DeckTopFirst);
        for (var i = deck.Count - 1; i >= 0; i--)
            _deck.Push(deck[i]);

        foreach (var kv in saved.ScoresTopFirst)
        {
            if (!Enum.TryParse<Team>(kv.Key, out var team) || !_teamScores.ContainsKey(team))
                continue;
            _teamScores[team] = new Stack<int>((kv.Value ?? []).Reverse());
        }

        ReplaceCards(Round.CurrentCardsOnTable, saved.Table);
        Round.TurnQueue = new Queue<IPlayer>(SeatsToPlayers(saved.TurnQueue));
        Round.OrginalTurnQueue = new Queue<IPlayer>(SeatsToPlayers(saved.OriginalTurnQueue));
        Round.CurrentBet = saved.Bet;
        Round.TrumpSuit = saved.Trump;
        Round.QueuedTrumpSuit = saved.QueuedTrump;
        Round.CurrentBidWinner = PlayerAt(saved.BidWinnerSeat);
        Round.Musik = ParseCards(saved.Musik);
        Round.Pass.Clear();
        foreach (var seat in saved.PassedSeats)
            Round.Pass.Add(PlayerAt(seat));

        foreach (var kv in saved.RoundPoints)
        {
            if (Enum.TryParse<Team>(kv.Key, out var team) && Round.TeamPoints.ContainsKey(team))
                Round.TeamPoints[team] = kv.Value;
        }
        foreach (var kv in saved.TeamWonAnyTake)
        {
            if (Enum.TryParse<Team>(kv.Key, out var team) && Round.TeamWonAnyTake.ContainsKey(team))
                Round.TeamWonAnyTake[team] = kv.Value;
        }

        Round.CardsPlayedInRound = saved.CardsPlayed;
        Round.PlayedCards.Clear();
        foreach (var played in saved.Played)
        {
            var card = ParseCards([played.Card]).FirstOrDefault();
            if (card != null)
                Round.PlayedCards.Add((PlayerAt(played.Seat), card));
        }
        Round.GivenCards.Clear();
        foreach (var given in saved.Given)
        {
            var card = ParseCards([given.Card]).FirstOrDefault();
            if (card != null)
                Round.GivenCards.Add((PlayerAt(given.From), PlayerAt(given.To), card));
        }
        Round.SuitToTeam = saved.Melds.Select(meld => Tuple.Create(meld.Suit, meld.Team)).ToList();

        foreach (var player in Players.Where(player => !player.IsBot))
        {
            player.ConnectionId = "";
            DisconnectedPlayers.Add(player);
        }
    }

    private IPlayer PlayerAt(int seat)
    {
        if (seat < 0 || seat >= _orderedPlayers.Count)
            return _orderedPlayers[0];
        return _orderedPlayers[seat];
    }

    private IEnumerable<IPlayer> SeatsToPlayers(IEnumerable<int> seats) => seats.Select(PlayerAt);

    private static void ReplaceCards(List<ICard> target, IEnumerable<string> names)
    {
        target.Clear();
        target.AddRange(ParseCards(names));
    }

    private static List<ICard> ParseCards(IEnumerable<string> names)
    {
        var cards = new List<ICard>();
        foreach (var name in names)
        {
            if (Card.TryFromShortName(name, out var card))
                cards.Add(card);
        }
        return cards;
    }

    private static IPlayer RestorePlayer(PersistedSeat seat)
    {
        IPlayer player = seat.IsBot
            ? new AIPlayer(seat.Nickname)
            : new HumanPlayer("", seat.Nickname, seat.PlayerId, seat.Avatar);
        player.Id = seat.PlayerId;
        player.Nickname = seat.Nickname;
        player.Avatar = seat.Avatar;
        player.IsBot = seat.IsBot;
        player.Team = seat.Team;
        player.Hand = ParseCards(seat.Hand);
        return player;
    }
}

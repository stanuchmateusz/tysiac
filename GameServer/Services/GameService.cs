using System.Collections.Immutable;
using GameServer.Models;
using GameServer.Models.Context;
using GameServer.Models.Enums;
using GameServer.Models.impl;
using GameServer.Models.Telemetry;
using GameServer.Services.Bot;
using GameServer.Utils;
using Serilog;

namespace GameServer.Services;

/// <summary>
/// Manages the core logic and state for a game of "Tysiąc".
/// This includes player management, turn progression, bidding, card play,
/// scoring, and overall game flow from start to finish.
/// </summary>
public partial class GameService
{
    private const int WinRequiredPoints = 1000;
    private const int MinPlayersStandard = 2;
    private const int MaxPlayersStandard = 3;
    private const int MaxLoggedBid = 400;

    public readonly ImmutableHashSet<IPlayer> Players;
    private readonly List<IPlayer> _orderedPlayers = new();
    private readonly List<Team> _teams = new();
    private readonly Dictionary<Team, Stack<int>> _teamScores = new();
    private int _targetHandSize;

    private Round Round { get; set; }

    private readonly Stack<ICard> _deck = [];

    public GamePhase CurrentPhase { get; set; } = GamePhase.Start;
    public string RoomCode { get; }
    public string GameId => _gameId;
    public bool IsPublic { get; private set; }
    public IGameSettings Settings => settings;
    public IReadOnlyList<IPlayer> SeatedPlayers => _orderedPlayers;
    private HashSet<IPlayer> DisconnectedPlayers { get; set; } = [];
    private readonly HashSet<string> _adminSpectators = new();
    private readonly HashSet<string> _publicSpectators = new();
    private readonly int _humanPlayersCount;
    private readonly IGameSettings settings;
    private readonly GameTrajectoryLogger? _trajectoryLogger;
    private string _gameId = Guid.NewGuid().ToString("N");
    private string? _rematchCode;
    private readonly object _rematchGate = new();
    private readonly HashSet<string> _rematchVotes = [];
    private readonly HashSet<string> _rematchDeclines = [];
    private readonly object _rematchVoteGate = new();
    private bool _rematchTriggered;
    private int _roundIdx;
    private int _stepIdx;
    private bool _logSuspended;
    private string? _logSource;

    public GameService(LobbyContext lobbyCtx, GameTrajectoryLogger? trajectoryLogger = null)
    {
        RoomCode = lobbyCtx.Code;
        IsPublic = lobbyCtx.IsPublic;
        settings = lobbyCtx.GameSettings;
        Players = [.. lobbyCtx.Players];
        _humanPlayersCount = Players.Count(player => !player.IsBot);
        _trajectoryLogger = trajectoryLogger;
        ShuffleDeck(
            InitCards()
            )
            .ForEach(_deck.Push);
        _targetHandSize = _deck.Count / Players.Count;
        InitGame(lobbyCtx);
    }

    /// <summary>
    /// Checks if all human players have left (disconnected from) the game.
    /// </summary>
    /// <returns><c>true</c> if the number of disconnected players equals the total number of human players; otherwise, <c>false</c>.</returns>
    public bool AllPlayersLeft()
    {
        return DisconnectedPlayers.Count == _humanPlayersCount;
    }

    private void InitGame(LobbyContext lobbyCtx)
    {
        _orderedPlayers.Clear();
        _teams.Clear();
        _teamScores.Clear();

        if (settings.GameMode == GameMode.Siadany)
        {
            if (lobbyCtx.Team1.Count != 2 || lobbyCtx.Team2.Count != 2)
                throw new InvalidOperationException("Siadany requires 2 players per team");

            _orderedPlayers.Add(lobbyCtx.Team1[0]);
            _orderedPlayers.Add(lobbyCtx.Team2[0]);
            _orderedPlayers.Add(lobbyCtx.Team1[1]);
            _orderedPlayers.Add(lobbyCtx.Team2[1]);

            lobbyCtx.Team1[0].Team = Team.Team1;
            lobbyCtx.Team1[1].Team = Team.Team1;
            lobbyCtx.Team2[0].Team = Team.Team2;
            lobbyCtx.Team2[1].Team = Team.Team2;

            _teams.Add(Team.Team1);
            _teams.Add(Team.Team2);
        }
        else
        {
            var availableTeams = new[] { Team.Team1, Team.Team2, Team.Team3, Team.Team4 };
            _orderedPlayers.AddRange(lobbyCtx.Players);
            for (var i = 0; i < _orderedPlayers.Count; i++)
            {
                _orderedPlayers[i].Team = availableTeams[i];
                _teams.Add(availableTeams[i]);
            }
        }

        foreach (var team in _teams.Distinct())
        {
            _teamScores[team] = new Stack<int>(new[] { 0 });
        }

        Round = new Round
        {
            TurnQueue = new Queue<IPlayer>(),
            TeamPoints = _teams.Distinct().ToDictionary(team => team, _ => 0),
            TeamWonAnyTake = _teams.Distinct().ToDictionary(team => team, _ => false)
        };

        StartQueueFromPlayer(_orderedPlayers[0]);
        Round.CurrentBidWinner = GetRightPlayer(_orderedPlayers[0]);
    }

    /// <summary>
    /// Pauses the game and increments the count of disconnected players.
    /// </summary>
    public void PauseGame(IPlayer player)
    {
        DisconnectedPlayers.Add(player);
        Log.Information("[{Room}] Game paused", RoomCode);
    }

    public void AbandoneGame(IPlayer player)
    {
        PauseGame(player);
        player.ConnectionId = "NULL";
        player.Nickname = "UNKNOWN";
        player.Id = "NULL";
    }

    /// <summary>
    /// Attempts to resume a paused game.
    /// Decrements the count of disconnected players. If all players are reconnected (DisconnectedPlayersCount is 0),
    /// the game is resumed. Otherwise, it remains paused.
    /// </summary>
    public void TryResumeGame(IPlayer player)
    {
        DisconnectedPlayers.Remove(player);
        if (DisconnectedPlayers.Count > 0)
        {
            Log.Information("[{Room}] Game cannot be resumed, {X} players are still disconnected", RoomCode, DisconnectedPlayers.Count);
            return;
        }
        Log.Information("[{Room}] Game resumed", RoomCode);
    }

    private void CreateAndInitNewRound(IPlayer startingPlayer)
    {
        Log.Information("[{Room}] Creating new round", RoomCode);
        Round = new Round
        {
            TeamPoints = _teams.Distinct().ToDictionary(team => team, _ => 0),
            TeamWonAnyTake = _teams.Distinct().ToDictionary(team => team, _ => false)
        };
        StartQueueFromPlayer(startingPlayer);
        Round.CurrentBidWinner = GetRightPlayer(startingPlayer);
        _deck.Clear(); //should be empty at the start of the round but clear anyway
        ShuffleDeck(
                InitCards()
            )
            .ForEach(card => _deck.Push(card));
        DealCards();
    }

    private void StartQueueFromPlayer(IPlayer player)
    {
        var startIndex = _orderedPlayers.IndexOf(player);
        if (startIndex < 0)
            throw new ArgumentException("Player not in turn order");

        for (var i = 0; i < _orderedPlayers.Count; i++)
        {
            Round.TurnQueue.Enqueue(_orderedPlayers[(startIndex + i) % _orderedPlayers.Count]);
        }
        Round.OrginalTurnQueue = new Queue<IPlayer>(Round.TurnQueue);
    }

    private void AdvanceTurn()
    {
        Log.Debug("[{Room}] Dequeuing player {Player}", RoomCode, Round.TurnQueue.Peek());
        Round.TurnQueue.Dequeue();
        Log.Debug("[{Room}] Queue: {X}", RoomCode, Round.TurnQueue);

        if (CurrentPhase is GamePhase.CardDistribution or GamePhase.IncreaseBet)
        {
            Log.Debug("[{Room}] GamePhase.{GamePhase}", RoomCode, CurrentPhase);
            Round.TurnQueue.Clear();
            Round.TurnQueue.Enqueue(Round.CurrentBidWinner);
        }
        if (Round.TurnQueue.Count == 0)
        {
            switch (CurrentPhase)
            {
                case GamePhase.Auction:
                    {
                        Log.Debug("[{Room}] GamePhase.Auction", RoomCode);
                        if (Round.Pass.Count < _orderedPlayers.Count - 1)
                        {
                            StartQueueFromPlayer(Round.OrginalTurnQueue.First());
                            // filter the queue - remove players that passed
                            Round.TurnQueue = new Queue<IPlayer>(Round.TurnQueue.ToArray().Where(p => !Round.Pass.Contains(p)));

                            Log.Debug("[{Room}] Starting queue from player {Player} with passed players {Players}", RoomCode, Round.CurrentBidWinner, Round.Pass);
                        }
                        break;
                    }
                case GamePhase.Playing:
                    {
                        Log.Debug("[{Room}] GamePhase.Playing", RoomCode);
                        if (Round.CurrentCardsOnTable.Count < _orderedPlayers.Count)
                        {
                            //queue is empty and there aren't 4 cards on the table
                            //(case after change of gamePhase From Card dist to Playing)
                            Log.Debug("[{Room}] Queue is empty, but there are cards on the table ( this should be called only after card distribution)", RoomCode);
                            StartQueueFromPlayer(Round.CurrentBidWinner);
                            Round.TurnQueue.Dequeue();
                        }
                        else
                        {
                            throw new InvalidOperationException("Invalid state - you shouldn't be here if there are 4 cards on the table");
                        }

                        break;
                    }
                case GamePhase.Start:
                case GamePhase.CardDistribution:
                case GamePhase.GameOver:
                case GamePhase.ShowTable:
                case GamePhase.IncreaseBet:
                    break;
                default:
                    throw new ArgumentOutOfRangeException("Unknown game phase: " + CurrentPhase);
            }
        }
        Log.Debug("[{Room}] Turn advanced to player {Player}", RoomCode, Round.TurnQueue.Peek());
    }

    private IPlayer GetLeftPlayer(IPlayer player)
    {
        ArgumentNullException.ThrowIfNull(player);
        var index = _orderedPlayers.IndexOf(player);
        if (index < 0)
            throw new ArgumentException("Unknown player");
        return _orderedPlayers[(index + 1) % _orderedPlayers.Count];
    }

    private IPlayer GetRightPlayer(IPlayer player)
    {
        ArgumentNullException.ThrowIfNull(player);
        var index = _orderedPlayers.IndexOf(player);
        if (index < 0)
            throw new ArgumentException("Unknown player");
        return _orderedPlayers[(index - 1 + _orderedPlayers.Count) % _orderedPlayers.Count];
    }

    private Stack<int> GetTeamPoints(IPlayer player, bool enemy = false)
    {
        if (player.Team == null)
            throw new ArgumentException("Player team is not set");

        return enemy ? GetOpponentsScoreStack(player.Team.Value) : _teamScores[player.Team.Value];
    }

    private int GetTeamRoundPoints(IPlayer player, bool enemy = false)
    {
        if (player.Team == null)
            throw new ArgumentException("Player team is not set");

        return enemy ? GetOpponentsRoundPoints(player.Team.Value) : Round.TeamPoints[player.Team.Value];
    }

    private Stack<int> GetOpponentsScoreStack(Team team)
    {
        var opponentTeams = _teams.Where(t => t != team).Distinct().ToList();
        return BuildAggregateScoreStack(opponentTeams);
    }

    private List<Team> GetOpponentTeamsInTurnOrder(Team team)
    {
        var player = _orderedPlayers.First(p => p.Team == team);
        var startIndex = _orderedPlayers.IndexOf(player);
        var opponentTeams = new List<Team>();
        for (var i = 1; i < _orderedPlayers.Count; i++)
        {
            var otherPlayer = _orderedPlayers[(startIndex + i) % _orderedPlayers.Count];
            if (otherPlayer.Team != null && otherPlayer.Team != team)
                opponentTeams.Add(otherPlayer.Team.Value);
        }
        return opponentTeams;
    }

    private int GetOpponentsRoundPoints(Team team)
    {
        var opponentTeams = _teams.Where(t => t != team).Distinct();
        return opponentTeams.Sum(t => Round.TeamPoints[t]);
    }

    private Stack<int> BuildAggregateScoreStack(IEnumerable<Team> teams)
    {
        var teamList = teams.ToList();
        if (teamList.Count == 0)
            return new Stack<int>(new[] { 0 });

        var scoreArrays = teamList.Select(t => _teamScores[t].ToArray()).ToList();
        var maxLength = scoreArrays.Max(arr => arr.Length);
        var sums = new int[maxLength];

        for (var i = 0; i < maxLength; i++)
        {
            var total = 0;
            foreach (var arr in scoreArrays)
            {
                if (i < arr.Length)
                    total += arr[i];
            }
            sums[i] = total;
        }

        return new Stack<int>(sums.Reverse());
    }

    /// <summary>
    /// Retrieves the current overall state of the game.
    /// This includes information about whose turn it is, the current game phase,
    /// cards currently on the table, the trump suit, the current bid, and the count of disconnected players.
    /// </summary>
    /// <returns>A <see cref="GameContext"/> object representing the current state of the game.</returns>
    /// <exception cref="InvalidOperationException">Thrown if the turn queue is empty, which can happen in certain uninitialized states.</exception>
    public GameContext GetGameState()
    {
        return new GameContext(
            Round.TurnQueue.Peek(),
                CurrentPhase,
                Round.CurrentCardsOnTable,
                Round.TrumpSuit.GetValueOrDefault(),
                Round.CurrentBet,
                settings.GameMode,
                DisconnectedPlayers,
                Round.Pass,
                CurrentPhase == GamePhase.ShowTable ? DetermineTakeWinner() : null
            )
        {
            GameId = _gameId,
            IsPublic = IsPublic
        };
    }
    /// <summary>
    /// Retrieves the context for a specific player, including their identity, teammate, adjacent players,
    /// and current team scores (both overall and for the current round).
    /// </summary>
    /// <param name="player">The player for whom to get the user context.</param>
    /// <returns>A <see cref="UserContext"/> object containing player-specific game state information.</returns>
    /// <exception cref="ArgumentNullException">Thrown if the input <paramref name="player"/> is null.</exception>
    /// <exception cref="ArgumentException">Thrown if the <paramref name="player"/>'s teammate cannot be found (which implies an invalid game state).</exception>
    public UserContext GetUserState(IPlayer player)
    {
        var startIndex = _orderedPlayers.IndexOf(player);
        if (startIndex < 0)
            throw new ArgumentException("Player not in turn order");

        var otherPlayers = new List<IPlayer>();
        for (var i = 1; i < _orderedPlayers.Count; i++)
        {
            otherPlayers.Add(_orderedPlayers[(startIndex + i) % _orderedPlayers.Count]);
        }

        if (player.Team == null)
            throw new ArgumentException("Team must be set at this point");

        // Get individual scores for each other player
        var otherPlayersScores = new List<Stack<int>>();
        foreach (var otherPlayer in otherPlayers)
        {
            if (otherPlayer.Team == null)
                throw new ArgumentException("Other player team must be set");
            otherPlayersScores.Add(_teamScores[otherPlayer.Team.Value]);
        }

        return new UserContext(
            player,
            otherPlayers,
            player.Team.Value,
            GetTeamPoints(player),
            GetTeamPoints(player, true),
            otherPlayersScores,
            GetTeamRoundPoints(player),
            GetTeamRoundPoints(player, true));
    }

    private void DealCards()
    {
        var initialHandSize = _targetHandSize - 1;
        for (var i = 0; i < initialHandSize; i++)
        {
            foreach (var player in _orderedPlayers)
            {
                player.Hand.Add(_deck.Pop());
            }
        }
        foreach (var player in _orderedPlayers)
        {
            SortCards(player);
        }
        Round.Musik = _deck.ToList();
        _deck.Clear();
    }

    /// <summary>
    /// Retrieves a player from the current game room based on their connection ID.
    /// </summary>
    /// <param name="contextConnectionId">The connection ID of the player to find.</param>
    /// <returns>The <see cref="IPlayer"/> object if found; otherwise, <c>null</c>.</returns>
    public IPlayer? GetPlayerFromRoom(string contextConnectionId)
    {
        return Players.FirstOrDefault(p => p.ConnectionId == contextConnectionId);
    }

    /// <summary>
    /// The human at this connection, or the same account after the socket id changed.
    /// </summary>
    public IPlayer? FindActor(string connectionId, string? userId)
    {
        var byConnection = GetPlayerFromRoom(connectionId);
        if (byConnection != null)
            return byConnection;
        if (string.IsNullOrWhiteSpace(userId))
            return null;

        var byUser = Players.FirstOrDefault(p => !p.IsBot && p.Id == userId);
        if (byUser == null)
            return null;

        byUser.ConnectionId = connectionId;
        DisconnectedPlayers.Remove(byUser);
        return byUser;
    }

    public bool HasAdminSpectators => _adminSpectators.Count > 0;
    public IReadOnlyCollection<string> AdminSpectators => _adminSpectators;

    public void AddAdminSpectator(string connectionId) => _adminSpectators.Add(connectionId);

    public void RemoveAdminSpectator(string connectionId) => _adminSpectators.Remove(connectionId);

    public bool HasPublicSpectators => _publicSpectators.Count > 0;
    public IReadOnlyCollection<string> PublicSpectators => _publicSpectators;

    public void AddPublicSpectator(string connectionId) => _publicSpectators.Add(connectionId);

    public void RemovePublicSpectator(string connectionId) => _publicSpectators.Remove(connectionId);

    public bool IsPlayerDisconnected(IPlayer player) => DisconnectedPlayers.Contains(player);

    public string GetOrCreateRematch(Func<string> create)
    {
        lock (_rematchGate)
        {
            if (_rematchCode != null)
                return _rematchCode;
            _rematchCode = create();
            return _rematchCode;
        }
    }

    public List<IPlayer> GetActiveHumanPlayers()
    {
        return Players
            .Where(player => !player.IsBot
                             && !string.IsNullOrEmpty(player.ConnectionId)
                             && player.ConnectionId != "NULL"
                             && !IsPlayerDisconnected(player))
            .ToList();
    }

    public RematchVoteState GetRematchVoteState()
    {
        lock (_rematchVoteGate)
        {
            var activeHumans = GetActiveHumanPlayers();
            var voted = activeHumans.Where(p => _rematchVotes.Contains(p.Id)).ToList();
            var declined = activeHumans.Where(p => _rematchDeclines.Contains(p.Id)).ToList();

            return new RematchVoteState
            {
                VotesNeeded = activeHumans.Count,
                VotesCount = voted.Count,
                VotedPlayerIds = voted.Select(p => p.Id).ToList(),
                DeclinedPlayerIds = declined.Select(p => p.Id).ToList(),
                VotedPlayerNicknames = voted.Select(p => p.Nickname).ToList(),
                DeclinedPlayerNicknames = declined.Select(p => p.Nickname).ToList()
            };
        }
    }

    public (RematchVoteState State, bool CanTriggerRematch) VoteRematch(IPlayer player, bool accept)
    {
        lock (_rematchVoteGate)
        {
            if (accept)
            {
                _rematchDeclines.Remove(player.Id);
                _rematchVotes.Add(player.Id);
            }
            else
            {
                _rematchVotes.Remove(player.Id);
                _rematchDeclines.Add(player.Id);
            }

            var state = GetRematchVoteState();
            if (_rematchTriggered)
                return (state, false);

            var canTrigger = state.VotesNeeded > 0 && state.VotesCount >= state.VotesNeeded;
            if (canTrigger)
                _rematchTriggered = true;

            return (state, canTrigger);
        }
    }

    public RematchVoteState CancelRematchVote(IPlayer player)
    {
        lock (_rematchVoteGate)
        {
            _rematchVotes.Remove(player.Id);
            _rematchDeclines.Remove(player.Id);
            return GetRematchVoteState();
        }
    }

    public (RematchVoteState State, bool CanTriggerRematch) CheckRematchAfterPlayerLeft(IPlayer player)
    {
        lock (_rematchVoteGate)
        {
            _rematchVotes.Remove(player.Id);
            _rematchDeclines.Remove(player.Id);
            var state = GetRematchVoteState();
            if (_rematchTriggered)
                return (state, false);

            var canTrigger = state.VotesNeeded > 0 && state.VotesCount >= state.VotesNeeded;
            if (canTrigger)
                _rematchTriggered = true;

            return (state, canTrigger);
        }
    }

    public AdminGameSummary ToAdminSummary()
    {
        var humanPlayers = Players.Where(p => !p.IsBot).ToList();
        return new AdminGameSummary
        {
            Code = RoomCode,
            GameMode = settings.GameMode,
            GamePhase = CurrentPhase,
            PlayerCount = Players.Count,
            HumanCount = humanPlayers.Count,
            DisconnectedCount = DisconnectedPlayers.Count,
            Players = Players.Select(p => new AdminGamePlayerSummary
            {
                Nickname = p.Nickname,
                IsBot = p.IsBot,
                Team = p.Team
            }).ToList()
        };
    }

    public AdminSpectatorContext GetAdminSpectatorState()
    {
        var players = _orderedPlayers.Select(p => new AdminSpectatorPlayerView
        {
            Player = p,
            Hand = p.Hand.ToList(),
            HandCount = p.Hand.Count,
            Team = p.Team,
            Score = p.Team != null ? _teamScores[p.Team.Value] : new Stack<int>()
        }).ToList();

        return new AdminSpectatorContext
        {
            GameCtx = GetGameState(),
            Players = players,
            RemainingDeck = Round.Musik.Count > 0 ? Round.Musik.ToList() : null,
            TeamRoundScores = Round.TeamPoints.ToDictionary(kv => kv.Key, kv => kv.Value)
        };
    }

    public AdminSpectatorContext GetWatchState()
    {
        var state = GetAdminSpectatorState();
        foreach (var view in state.Players)
        {
            view.HandCount = view.Hand.Count;
            view.Hand = [];
        }
        state.RemainingDeck = null;
        return state;
    }

    /// <summary>
    /// Starts the game if there are exactly four players.
    /// Deals cards to all players and transitions the game to the <c>GamePhase.Auction</c> phase.
    /// </summary>
    /// <exception cref="InvalidOperationException">Thrown if the number of players is not equal to 4.</exception>
    public void StartGame()
    {
        if (settings.GameMode == GameMode.Siadany && Players.Count != 4)
            throw new InvalidOperationException("Game not ready to start");
        if (settings.GameMode == GameMode.Standard && (Players.Count < MinPlayersStandard || Players.Count > MaxPlayersStandard))
            throw new InvalidOperationException("Game not ready to start");

        DealCards();
        StartAuction();
        LogLifecycle("game_start");
        LogLifecycle("round_start");
    }

    private void StartAuction()
    {
        CurrentPhase = GamePhase.Auction;
        Round.CurrentBet = 100;
    }

    /// <summary>
    /// Allows a player to place a bid during the <c>GamePhase.Auction</c> or to increase their winning bid during <c>GamePhase.IncreaseBet</c>.
    /// The bid must be higher than the current highest bid.
    /// If the bid is valid, the player becomes the current highest bidder.
    /// If the game is in <c>GamePhase.IncreaseBet</c>, placing a bid also signifies the end of the bidding increase,
    /// and the game will transition to <c>GamePhase.CardDistribution</c>.
    /// The turn is advanced after the bid.
    /// </summary>
    /// <param name="player">The player placing or increasing the bid.</param>
    /// <param name="bid">The amount of the bid.</param>
    /// <exception cref="ArgumentException">Thrown if the bid is not higher than the current highest bid.</exception>
    /// <exception cref="InvalidOperationException">Thrown by the subsequent call to <c>PassBid</c> if <c>CurrentPhase</c> is <c>GamePhase.IncreaseBet</c> but other conditions within <c>PassBid</c> are not met (though this specific path in <c>PlaceBid</c> should ensure <c>PassBid</c> is called in a valid context for its <c>GamePhase.IncreaseBet</c> logic).</exception>
    public void PlaceBid(IPlayer player, int bid)
    {
        if (bid <= Round.CurrentBet) throw new ArgumentException("Bid must be higher");
        if (bid % 10 != 0) throw new ArgumentException("Bid must be divisible by 10");

        LogDecision(player, new DecisionAction { Type = "Bid", Bid = bid }, BuildLegalBidActions());

        Round.CurrentBet = bid;
        Round.CurrentBidWinner = player;
        if (CurrentPhase == GamePhase.IncreaseBet)
        {
            PassBid(player, logAction: false);
        }
        AdvanceTurn();
    }

    /// <summary>
    /// Allows a player to pass during the <c>GamePhase.Auction</c> or <c>GamePhase.IncreaseBet</c> phases.
    /// If in <c>GamePhase.Auction</c> and three players have passed, the current highest bidder wins the auction,
    /// receives the 'musik' cards, their hand is sorted, and the game transitions to <c>GamePhase.IncreaseBet</c>.
    /// If in <c>GamePhase.IncreaseBet</c> (meaning the auction winner is passing on increasing their bid further),
    /// the game transitions to <c>GamePhase.CardDistribution</c>.
    /// The turn is advanced after the pass.
    /// </summary>
    /// <param name="player">The player who is passing.</param>
    /// <exception cref="InvalidOperationException">Thrown if the current game phase is not <c>GamePhase.Auction</c> or <c>GamePhase.IncreaseBet</c>.</exception>
    public void PassBid(IPlayer player, bool logAction = true)
    {
        if (CurrentPhase is not (GamePhase.Auction or GamePhase.IncreaseBet))
        {
            throw new InvalidOperationException("Invalid State!");
        }

        if (logAction)
            LogDecision(player, new DecisionAction { Type = "Pass" }, BuildLegalBidActions());

        Round.Pass.Add(player);
        Log.Debug("[{Room}] Player {Player} passed", RoomCode, player);
        if (Round.Pass.Count == _orderedPlayers.Count - 1 && CurrentPhase == GamePhase.Auction)
        {
            var winner = Round.CurrentBidWinner;
            Log.Debug("[{Room}] Player {Player} won auction", RoomCode, winner);
            CurrentPhase = settings.AllowRaise ? GamePhase.IncreaseBet : GamePhase.CardDistribution;
            MoveMusikToBindWinner(winner);
            SortCards(winner);
        }
        else if (CurrentPhase == GamePhase.IncreaseBet)
        {
            CurrentPhase = GamePhase.CardDistribution;
        }
        AdvanceTurn();
    }

    private void MoveMusikToBindWinner(IPlayer winner)
    {
        winner.Hand.AddRange(Round.Musik);
        Round.Musik.Clear();
    }

    /// <summary>
    /// Allows the auction winner (distributor) to give one of their surplus cards to another player (target).
    /// This method is used exclusively during the <c>GamePhase.CardDistribution</c> phase.
    /// After successfully transferring a card, if the distributor is left with 6 cards, the game phase changes to <c>GamePhase.Playing</c>.
    /// Otherwise, the turn remains with the distributor to continue distributing cards.
    /// </summary>
    /// <param name="distributor">The player distributing the card (the auction winner).</param>
    /// <param name="cardToGiveShortName">The short name of the card to be given.</param>
    /// <param name="target">The player who will receive the card.</param>
    /// <exception cref="InvalidOperationException">Thrown when:
    /// - The current game phase is not <c>GamePhase.CardDistribution</c>.
    /// - The distributor attempts to give a card to themselves.
    /// - It is not the distributor's turn.
    /// - The target player already has 6 cards in their hand.
    /// - The distributor has already distributed all their surplus cards (has 6 or fewer cards).
    /// - The distributor does not have the specified card in their hand.
    /// </exception>
    public void DistributeCard(IPlayer distributor, string cardToGiveShortName, IPlayer target)
    {
        if (CurrentPhase != GamePhase.CardDistribution)
            throw new InvalidOperationException("Invalid State!");

        if (distributor == target)
            throw new InvalidOperationException("Can't give yourself a card!");

        if (distributor != Round.TurnQueue.Peek())
            throw new InvalidOperationException("It's not your turn");

        if (target.Hand.Count >= _targetHandSize)
            throw new InvalidOperationException("Target player already has enough cards");

        if (distributor.Hand.Count <= _targetHandSize)
            throw new InvalidOperationException("You have already distributed all your cards");

        var cardToGive = distributor.Hand.FirstOrDefault(c => c.ShortName == cardToGiveShortName);

        if (cardToGive == null)
            throw new InvalidOperationException($"{distributor} doesn't have a card {cardToGive}");

        LogDecision(
            distributor,
            new DecisionAction
            {
                Type = "GiveCard",
                Card = cardToGive.ShortName,
                TargetSeat = SeatOf(target)
            },
            BuildLegalGiveActions(distributor));

        distributor.Hand.Remove(cardToGive);
        target.Hand.Add(cardToGive);
        Round.GivenCards.Add((distributor, target, cardToGive));

        // check if all cards are distributed
        if (_orderedPlayers.All(p => p.Hand.Count == _targetHandSize))
        {
            foreach (var player in _orderedPlayers)
            {
                SortCards(player);
            }
            // All players have target hand size, move to playing phase
            CurrentPhase = GamePhase.Playing;
            Log.Debug("[{Room}] All cards distributed, moving to playing phase", RoomCode);
        }
        else
        {
            AdvanceTurn();
        }
    }

    private static void SortCards(IPlayer player)
    {
        if (player.IsBot)
            return;
        var suitOrder = new Dictionary<CardSuit, int>
        {
            { CardSuit.Hearts, 0 },
            { CardSuit.Diamonds, 1 },
            { CardSuit.Clubs, 2 },
            { CardSuit.Spades, 3 }
        };

        player.Hand = player.Hand
            .OrderBy(card => suitOrder[card.Suit])
            .ThenByDescending(card => card.Points)
            .ToList();
    }

    /// <summary>
    /// Allows a player to play a card from their hand.
    /// Validates if it's the player's turn, if the player possesses the card,
    /// if the game is in the 'Playing' phase, and if the card is a valid play according to game rules.
    /// Removes the card from the player's hand and adds it to the cards on the table.
    /// Checks for meld announcements (e.g., King-Queen pair) to set or queue the trump suit.
    /// If four cards are on the table, the phase changes to 'ShowTable'; otherwise, the turn is advanced.
    /// </summary>
    /// <param name="player">The player attempting to play the card.</param>
    /// <param name="card">The card to be played.</param>
    /// <exception cref="InvalidOperationException">Thrown if:
    /// - It's not the specified player's turn.
    /// - The player does not have the specified card in their hand.
    /// - The current game phase is not <c>GamePhase.Playing</c>.
    /// - The card is not a valid play according to the current game state and rules (e.g., not following suit when required and able).
    /// </exception>
    /// <exception cref="ArgumentException">Thrown if the player's team is not set when a meld is announced (should not happen in a valid game state).</exception>
    public void PlayCard(IPlayer player, ICard card)
    {
        if (player != Round.TurnQueue.Peek())
            throw new InvalidOperationException("Not your turn");

        if (!player.Hand.Contains(card))
            throw new InvalidOperationException("Card not in hand");

        if (CurrentPhase != GamePhase.Playing)
            throw new InvalidOperationException("Invalid gamePhase:" + CurrentPhase);

        var firstCardOnTheTable = Round.CurrentCardsOnTable.FirstOrDefault();
        var lastCardOnTheTable = Round.CurrentCardsOnTable.LastOrDefault();

        if (firstCardOnTheTable != null && !CardUtils.CanPlay(card, firstCardOnTheTable, player.Hand, Round.CurrentCardsOnTable, Round.TrumpSuit))
        {
            throw new InvalidOperationException("Cannot play that card");
        }

        LogDecision(
            player,
            new DecisionAction { Type = "PlayCard", Card = card.ShortName },
            BuildLegalPlayActions(player));

        player.Hand.Remove(card);

        // Check for meld announcement
        Log.Debug("[{Room}] {Player} is putting {Card} on {LastCard} ", RoomCode, player, card, lastCardOnTheTable);
        if (CardUtils.ShouldRegisterMeld(settings.GameMode, card, firstCardOnTheTable, lastCardOnTheTable, player.Hand))
        {
            if (Round.CurrentCardsOnTable.Count == 0) // announce trump right away
            {
                Log.Debug("[{Room}] New Trump Suit announced by player {Player} with card {Card}", RoomCode,
                    player.Nickname, card.ShortName);
                Round.TrumpSuit = card.Suit;
            }
            else if (settings.GameMode == GameMode.Siadany)
            {
                Log.Debug("[{Room}] New Trump will be announced next round", RoomCode);
                Round.QueuedTrumpSuit = card.Suit;
            }
            Round.SuitToTeam.Add(new Tuple<CardSuit, Team>(card.Suit,
                player.Team ?? throw new ArgumentException("Team must be set at this point")));
        }
        Round.CurrentCardsOnTable.Add(card);
        Round.PlayedCards.Add((player, card));
        Round.CardsPlayedInRound++;
        Log.Debug("[{Room}] Player {Player} played card {Card}, and there are {X} cards on the table", RoomCode, player.Nickname, card.ShortName, Round.CurrentCardsOnTable.Count);
        if (Round.CurrentCardsOnTable.Count == _orderedPlayers.Count)
        {
            CurrentPhase = GamePhase.ShowTable;
        }
        else
        {
            AdvanceTurn();
        }
    }

    private static int RoundTo10(int value)
    {
        return ((value + 5) / 10) * 10;
    }

    /// <summary>
    /// Finalizes the current take (trick) in the game.
    /// This involves determining the winner of the take, awarding points,
    /// updating the trump suit if a new one was announced, clearing the table,
    /// and setting up the next turn. If all cards have been played, it proceeds to end the round.
    /// </summary>
    public Dictionary<Team, RoundSummary>? CompleteTake()
    {
        var winner = DetermineTakeWinner();
        var trickCards = Round.CurrentCardsOnTable.Select(c => c.ShortName).ToList();
        var trickPoints = Round.CurrentCardsOnTable.Sum(card => card.Points);

        LogTrickEnd(winner, trickPoints, trickCards);

        //dequeue trump suit (if required)
        if (settings.GameMode == GameMode.Siadany && Round.QueuedTrumpSuit != null)
        {
            Round.TrumpSuit = Round.QueuedTrumpSuit;
            Round.QueuedTrumpSuit = null;
        }

        if (winner.Team == null)
            throw new ArgumentException("Winner team is not set");

        Round.TeamPoints[winner.Team.Value] += trickPoints;
        Round.TeamWonAnyTake[winner.Team.Value] = true;

        // Clear the current cards on the table 
        Round.CurrentCardsOnTable.Clear();

        // Set the queue that the winner starts the next turn
        Round.TurnQueue.Clear();
        StartQueueFromPlayer(winner);

        // check if all players have played their cards
        if (_orderedPlayers.All(player => player.Hand.Count == 0))
        {
            return EndRound();
        }

        return null;
    }

    private IPlayer DetermineTakeWinner()
    {
        var cardsOnTable = Round.CurrentCardsOnTable;
        var playersOrder = Round.OrginalTurnQueue.ToArray();
        var trump = Round.TrumpSuit;
        var winnerIdx = 0;
        ICard? highestTrump = null;
        var highestTrumpIdx = -1;
        var highestCard = cardsOnTable[0];
        // First card on the table determines the lead suit
        if (trump.HasValue)
        {
            for (var i = 0; i < cardsOnTable.Count; i++)
            {
                if (cardsOnTable[i].Suit != trump ||
                    (highestTrump != null && cardsOnTable[i].Points <= highestTrump.Points)) continue;
                highestTrump = cardsOnTable[i];
                highestTrumpIdx = i;
            }
            if (highestTrump != null)
            {
                // If there is a trump card, the winner is the player with the highest trump
                return playersOrder[highestTrumpIdx];
            }
        }
        //If there is no trump, we need to find the highest card in the lead suit
        var leadSuit = cardsOnTable[0].Suit;
        for (var i = 1; i < cardsOnTable.Count; i++)
        {
            if (cardsOnTable[i].Suit != leadSuit || cardsOnTable[i].Points <= highestCard.Points) continue;
            highestCard = cardsOnTable[i];
            winnerIdx = i;
        }
        return playersOrder[winnerIdx];
    }

    private int TrumpPointsForTeam(Team team)
    {
        var teamHasAnyPoints = Round.TeamWonAnyTake.TryGetValue(team, out var hasWon) && hasWon;
        var trumps = Round.SuitToTeam.Where(x => x.Item2 == team);
        return teamHasAnyPoints ? trumps.Sum(tuple => CardUtils.GetTrumpPoints(tuple.Item1)) : 0;
    }

    private Dictionary<Team, RoundSummary>? EndRound()
    {
        Log.Information("[{Room}] Round ended. Team points: {TeamPoints}", RoomCode, Round.TeamPoints);

        var betWinner = Round.CurrentBidWinner;
        if (betWinner.Team == null)
            throw new ArgumentException("Bet winner team is not set");

        const int threshold = WinRequiredPoints - WinRequiredPoints / 10; //900
        foreach (var team in _teams.Distinct())
        {
            var roundPoints = Round.TeamPoints[team] + TrumpPointsForTeam(team);
            if (team == betWinner.Team.Value)
            {
                if (roundPoints >= Round.CurrentBet)
                {
                    Log.Debug("[{Room}] Team {Team} met bet {Points}/{BetAmount}", RoomCode, team, roundPoints, Round.CurrentBet);
                    var earnedPoints = settings.UnlimitedWin ? RoundTo10(roundPoints) : Round.CurrentBet;
                    _teamScores[team].Push(_teamScores[team].Peek() + earnedPoints);
                }
                else
                {
                    Log.Debug("[{Room}] Team {Team} failed bet {Points}/{BetAmount}", RoomCode, team, roundPoints, Round.CurrentBet);
                    _teamScores[team].Push(_teamScores[team].Peek() - Round.CurrentBet);
                }
            }
            else
            {
                var teamBasePoints = RoundTo10(Round.TeamPoints[team]) + TrumpPointsForTeam(team);
                if (_teamScores[team].Peek() < threshold)
                {
                    Log.Debug("[{Room}] Team {Team} got {Points}", RoomCode, team, teamBasePoints);
                    _teamScores[team].Push(_teamScores[team].Peek() + teamBasePoints);
                }
                else
                {
                    Log.Debug("[{Room}] Team {Team} did not get enough points, no points added", RoomCode, team);
                    _teamScores[team].Push(_teamScores[team].Peek());
                }
            }
        }
        Log.Debug("[{Room}] Points after round: {Points}", RoomCode, _teamScores.ToDictionary(k => k.Key, v => v.Value.Peek()));

        var gameOver = IsGameOver();
        LogRoundEnd(gameOver);

        if (gameOver)
        {
            //Log.Information("[{Room}] Game over! Team 1 points: {PointsTeam1}, Team 2 points: {PointsTeam2}", RoomCode, _pointsTeam1, _pointsTeam2);
            FinishGame();
            LogGameEnd();
            return null;
        }
        var summary = _teams.Distinct().ToDictionary(team => team, CreateRoundSummary);

        CurrentPhase = GamePhase.Auction;
        Log.Debug("[{Room}] Game reset to start phase", RoomCode);
        var lastRoomStartPlayer = Round.OrginalTurnQueue.First();
        CreateAndInitNewRound(lastRoomStartPlayer);
        _roundIdx++;
        LogLifecycle("round_start");
        Log.Debug("[{Room}] New round created, starting player: {Player}", RoomCode, Round.TurnQueue.FirstOrDefault());
        return summary;
    }

    private RoundSummary CreateRoundSummary(Team team)
    {
        var opponentTeams = _teams.Where(t => t != team).Distinct().ToList();
        var teamWonAnyTake = Round.TeamWonAnyTake.TryGetValue(team, out var won) && won;
        var teamMelds = teamWonAnyTake
            ? Round.SuitToTeam.Where(x => x.Item2 == team).Select(tuple => tuple.Item1)
            : [];

        var opponentMelds = opponentTeams
            .Where(t => Round.TeamWonAnyTake.TryGetValue(t, out var oppWon) && oppWon)
            .SelectMany(t => Round.SuitToTeam.Where(x => x.Item2 == t).Select(tuple => tuple.Item1));

        var teamScoreDelta = GetScoreDelta(_teamScores[team]);
        var opponentScoreDelta = opponentTeams.Sum(t => GetScoreDelta(_teamScores[t]));

        int[] otherPlayersScoreFromCards;
        CardSuit[][] otherPlayersMeldSuits;
        int[] otherPlayersFinalScores;

        if (settings.GameMode == GameMode.Standard)
        {
            var orderedOpponentTeams = GetOpponentTeamsInTurnOrder(team);
            otherPlayersScoreFromCards = orderedOpponentTeams
                .Select(t => Round.TeamPoints[t])
                .ToArray();
            otherPlayersMeldSuits = orderedOpponentTeams
                .Select(t =>
                {
                    var oppWon = Round.TeamWonAnyTake.TryGetValue(t, out var wonTake) && wonTake;
                    return oppWon
                        ? Round.SuitToTeam.Where(x => x.Item2 == t).Select(tuple => tuple.Item1).ToArray()
                        : Array.Empty<CardSuit>();
                })
                .ToArray();
            otherPlayersFinalScores = orderedOpponentTeams
                .Select(t => GetScoreDelta(_teamScores[t]))
                .ToArray();
        }
        else
        {
            otherPlayersScoreFromCards = [];
            otherPlayersMeldSuits = [];
            otherPlayersFinalScores = [];
        }

        return new RoundSummary(
            Round.CurrentBet,
            Round.CurrentBidWinner.Team == team,
            Round.TeamPoints[team],
            opponentTeams.Sum(t => Round.TeamPoints[t]),
            teamMelds.ToArray(),
            opponentMelds.ToArray(),
            teamScoreDelta,
            opponentScoreDelta,
            otherPlayersScoreFromCards,
            otherPlayersMeldSuits,
            otherPlayersFinalScores
        );
    }

    private static int GetScoreDelta(Stack<int> scores)
    {
        var values = scores.ToArray();
        if (values.Length <= 1)
            return values.Length == 0 ? 0 : values[0];
        return values[0] - values[1];
    }
    private bool IsGameOver()
    {
        return _teamScores.Values.Any(stack =>
            stack.Peek() >= WinRequiredPoints || stack.Peek() <= -WinRequiredPoints);
    }

    private void FinishGame()
    {
        CurrentPhase = GamePhase.GameOver;
    }

    private static List<ICard> ShuffleDeck(List<ICard> deck)
    {
        var rng = new Random();
        var n = deck.Count;
        while (n > 1)
        {
            n--;
            var k = rng.Next(n + 1);
            (deck[n], deck[k]) = (deck[k], deck[n]);
        }
        return deck;
    }

    private List<ICard> InitCards()
    {
        Log.Debug("[{Room}] Initializing TableService", RoomCode);

        var allowedRanks = new[]
        {
            CardRank.As, CardRank.King, CardRank.Queen, CardRank.Jack, CardRank.Ten, CardRank.Nine
        };

        return [.. Enum.GetValues<CardSuit>()
            .SelectMany(suit => allowedRanks.Select(rank => new Card(rank, suit)))
            .Cast<ICard>()];
    }

    #region Trajectory logging (ML)

    private int SeatOf(IPlayer player) => _orderedPlayers.IndexOf(player);

    private ActorSnapshot BuildActor(IPlayer player) => new()
    {
        PlayerId = player.Id,
        Seat = SeatOf(player),
        Team = player.Team?.ToString(),
        IsBot = player.IsBot
    };

    private OracleState BuildOracle()
    {
        var tableSeats = Round.OrginalTurnQueue
            .Take(Round.CurrentCardsOnTable.Count)
            .Select(SeatOf)
            .ToList();

        return new OracleState
        {
            Seats = _orderedPlayers.Select((p, i) => new SeatHand
            {
                Seat = i,
                PlayerId = p.Id,
                Nickname = p.Nickname,
                Team = p.Team?.ToString(),
                IsBot = p.IsBot,
                Hand = p.Hand.Select(c => c.ShortName).ToList()
            }).ToList(),
            CardsOnTable = Round.CurrentCardsOnTable.Select(c => c.ShortName).ToList(),
            TableSeats = tableSeats,
            Trump = Round.TrumpSuit?.ToString(),
            QueuedTrump = Round.QueuedTrumpSuit?.ToString(),
            CurrentBet = Round.CurrentBet,
            BidWinnerSeat = Round.CurrentBidWinner is null ? null : SeatOf(Round.CurrentBidWinner),
            PassedSeats = Round.Pass.Select(SeatOf).Where(s => s >= 0).ToList(),
            TurnQueueSeats = Round.TurnQueue.Select(SeatOf).ToList(),
            Musik = Round.Musik.Select(c => c.ShortName).ToList(),
            TeamRoundPoints = Round.TeamPoints.ToDictionary(kv => kv.Key.ToString(), kv => kv.Value),
            TeamTotalScores = _teamScores.ToDictionary(kv => kv.Key.ToString(), kv => kv.Value.Peek()),
            Melds = Round.SuitToTeam.Select(t => new MeldSnapshot
            {
                Suit = t.Item1.ToString(),
                Team = t.Item2.ToString()
            }).ToList()
        };
    }

    private GameLogEvent BaseEvent(string eventType) => new()
    {
        EventType = eventType,
        GameId = _gameId,
        RoomCode = RoomCode,
        RoundIdx = _roundIdx,
        StepIdx = _stepIdx,
        GameMode = settings.GameMode.ToString(),
        AllowRaise = settings.AllowRaise,
        UnlimitedWin = settings.UnlimitedWin,
        Source = _logSource,
        Phase = CurrentPhase.ToString(),
        Oracle = BuildOracle()
    };

    private bool ShouldLog => _trajectoryLogger is { Enabled: true } && !_logSuspended;

    private void WriteLog(GameLogEvent ev) => _trajectoryLogger?.Append(ev);

    private void LogDecision(IPlayer actor, DecisionAction action, List<string> legalActions)
    {
        if (!ShouldLog) return;
        _stepIdx++;
        WriteLog(BaseEvent("decision") with
        {
            Actor = BuildActor(actor),
            Action = action,
            LegalActions = legalActions
        });
    }

    private void LogLifecycle(string eventType)
    {
        if (!ShouldLog) return;
        WriteLog(BaseEvent(eventType));
    }

    private void LogTrickEnd(IPlayer winner, int points, List<string> cards)
    {
        if (!ShouldLog) return;
        WriteLog(BaseEvent("trick_end") with
        {
            Trick = new TrickOutcome
            {
                WinnerSeat = SeatOf(winner),
                WinnerPlayerId = winner.Id,
                Points = points,
                Cards = cards
            }
        });
    }

    private void LogRoundEnd(bool gameOver)
    {
        if (!ShouldLog) return;
        var scoresAfter = _teamScores.ToDictionary(kv => kv.Key.ToString(), kv => kv.Value.Peek());
        var deltas = _teamScores.ToDictionary(kv => kv.Key.ToString(), kv => GetScoreDelta(kv.Value));
        WriteLog(BaseEvent("round_end") with
        {
            Round = new RoundOutcome
            {
                TeamRoundPoints = Round.TeamPoints.ToDictionary(kv => kv.Key.ToString(), kv => kv.Value),
                TeamScoreAfter = scoresAfter,
                TeamScoreDelta = deltas,
                Bid = Round.CurrentBet,
                BidWinnerSeat = Round.CurrentBidWinner is null ? null : SeatOf(Round.CurrentBidWinner),
                GameOver = gameOver
            }
        });
    }

    public FinishedMatchDraft? ExportFinishedMatch()
    {
        if (CurrentPhase != GamePhase.GameOver || _teamScores.Count == 0 || _orderedPlayers.Count == 0)
            return null;

        var finals = FinalScoresByTeam();
        var winners = WinningTeamNames(finals);
        var seats = new List<FinishedSeatDraft>(_orderedPlayers.Count);
        for (var seat = 0; seat < _orderedPlayers.Count; seat++)
        {
            var player = _orderedPlayers[seat];
            var team = player.Team?.ToString() ?? "";
            finals.TryGetValue(team, out var score);
            seats.Add(new FinishedSeatDraft
            {
                PlayerId = player.Id,
                Nickname = player.Nickname,
                Team = team,
                FinalScore = score,
                IsWinner = team.Length > 0 && winners.Contains(team),
                IsBot = player.IsBot,
                Seat = seat
            });
        }

        return new FinishedMatchDraft
        {
            GameId = _gameId,
            RoomCode = RoomCode,
            GameMode = settings.GameMode.ToString(),
            Seats = seats
        };
    }

    private Dictionary<string, int> FinalScoresByTeam() =>
        _teamScores.ToDictionary(kv => kv.Key.ToString(), kv => kv.Value.Peek());

    private static List<string> WinningTeamNames(Dictionary<string, int> finals)
    {
        var winners = finals
            .Where(kv => kv.Value >= WinRequiredPoints)
            .Select(kv => kv.Key)
            .ToList();
        if (winners.Count == 0)
        {
            var best = finals.Values.DefaultIfEmpty(int.MinValue).Max();
            winners = finals.Where(kv => kv.Value == best).Select(kv => kv.Key).ToList();
        }
        return winners;
    }

    private void LogGameEnd()
    {
        if (!ShouldLog) return;
        var finals = FinalScoresByTeam();
        var winners = WinningTeamNames(finals);

        WriteLog(BaseEvent("game_end") with
        {
            Game = new GameOutcome
            {
                FinalScores = finals,
                WinningTeams = winners
            }
        });
    }

    public IPlayer GetPlayerAtSeat(int seat) => _orderedPlayers[seat];

    /// <summary>
    /// The acting player's view (own hand + public info) in the same shape as observations rebuilt from game-logs.
    /// </summary>
    public BotObservation BuildBotObservation(IPlayer player)
    {
        var seat = SeatOf(player);
        if (seat < 0)
            throw new ArgumentException("Player not in turn order");

        var legalActions = CurrentPhase switch
        {
            GamePhase.Auction or GamePhase.IncreaseBet => BuildLegalBidActions(),
            GamePhase.CardDistribution => BuildLegalGiveActions(player),
            GamePhase.Playing => BuildLegalPlayActions(player),
            _ => []
        };

        return new BotObservation
        {
            Phase = CurrentPhase.ToString(),
            GameMode = settings.GameMode.ToString(),
            NumSeats = _orderedPlayers.Count,
            Seat = seat,
            SeatTeams = _orderedPlayers.Select(p => p.Team?.ToString()).ToList(),
            Hand = player.Hand.Select(c => c.ShortName).ToList(),
            CardsOnTable = Round.CurrentCardsOnTable.Select(c => c.ShortName).ToList(),
            TableSeats = Round.OrginalTurnQueue.Take(Round.CurrentCardsOnTable.Count).Select(SeatOf).ToList(),
            PlayedCards = Round.PlayedCards
                .Where(p => !Round.CurrentCardsOnTable.Contains(p.Card))
                .Select(p => new PlayedCardObservation { Seat = SeatOf(p.Player), Card = p.Card.ShortName })
                .ToList(),
            GivenCards = Round.GivenCards
                .Where(g => g.From == player)
                .Select(g => new GivenCardObservation { Card = g.Card.ShortName, TargetSeat = SeatOf(g.To) })
                .ToList(),
            Trump = Round.TrumpSuit?.ToString(),
            QueuedTrump = Round.QueuedTrumpSuit?.ToString(),
            CurrentBet = Round.CurrentBet,
            BidWinnerSeat = Round.CurrentBidWinner is null ? null : SeatOf(Round.CurrentBidWinner),
            PassedSeats = Round.Pass.Select(SeatOf).Where(s => s >= 0).ToList(),
            TeamRoundPoints = Round.TeamPoints.ToDictionary(kv => kv.Key.ToString(), kv => kv.Value),
            TeamTotalScores = _teamScores.ToDictionary(kv => kv.Key.ToString(), kv => kv.Value.Peek()),
            Melds = Round.SuitToTeam.Select(t => new MeldSnapshot
            {
                Suit = t.Item1.ToString(),
                Team = t.Item2.ToString()
            }).ToList(),
            LegalActions = legalActions
        };
    }

    private List<string> BuildLegalBidActions()
    {
        var actions = new List<string> { "pass" };
        for (var bid = Round.CurrentBet + 10; bid <= MaxLoggedBid; bid += 10)
            actions.Add($"bid:{bid}");
        return actions;
    }

    private List<string> BuildLegalGiveActions(IPlayer distributor)
    {
        var targets = _orderedPlayers
            .Where(p => p != distributor && p.Hand.Count < _targetHandSize)
            .Select(SeatOf)
            .ToList();
        var actions = new List<string>();
        foreach (var card in distributor.Hand)
        {
            foreach (var seat in targets)
                actions.Add($"give:{card.ShortName}:{seat}");
        }
        return actions;
    }

    private List<string> BuildLegalPlayActions(IPlayer player)
    {
        var first = Round.CurrentCardsOnTable.FirstOrDefault();
        return player.Hand
            .Where(c => first == null || CardUtils.CanPlay(c, first, player.Hand, Round.CurrentCardsOnTable, Round.TrumpSuit))
            .Select(c => $"play:{c.ShortName}")
            .ToList();
    }

    #endregion
}

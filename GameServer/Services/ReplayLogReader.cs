using System.Text.Json;
using GameServer.Models;
using GameServer.Models.Context;
using GameServer.Models.Enums;
using GameServer.Models.impl;
using GameServer.Models.Telemetry;
using Serilog;

namespace GameServer.Services;

/// <summary>
/// Reads GAME_LOG_DIR JSONL dumps and rebuilds spectator frames for admin replay.
/// </summary>
public sealed class ReplayLogReader
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    private readonly string _dir;
    private readonly bool _loggingEnabled;
    private readonly object _gate = new();
    private string _cacheKey = "";
    private AdminGameLogList _cachedList = new() { LoggingEnabled = false, Games = [] };

    public ReplayLogReader(GameTrajectoryLogger logger)
        : this(logger.LogDirectory, logger.Enabled)
    {
    }

    public ReplayLogReader(string directory, bool loggingEnabled = true)
    {
        _dir = directory;
        _loggingEnabled = loggingEnabled;
    }

    public AdminGameLogList ListGames()
    {
        lock (_gate)
        {
            var key = ComputeCacheKey();
            if (key == _cacheKey)
                return _cachedList;

            var games = ReadAllEvents()
                .GroupBy(e => e.Event.GameId, StringComparer.Ordinal)
                .Where(g => !string.IsNullOrWhiteSpace(g.Key))
                .Select(BuildSummary)
                .OrderByDescending(g => g.StartedAt)
                .ToList();

            _cacheKey = key;
            _cachedList = new AdminGameLogList
            {
                LoggingEnabled = _loggingEnabled,
                Games = games
            };
            return _cachedList;
        }
    }

    public AdminGameReplay? GetReplay(string gameId)
    {
        if (string.IsNullOrWhiteSpace(gameId))
            return null;

        var events = ReadAllEvents()
            .Where(e => string.Equals(e.Event.GameId, gameId, StringComparison.Ordinal)
                        && e.Event.Oracle != null)
            .OrderBy(e => e.Event.Ts)
            .ThenBy(e => e.File, StringComparer.Ordinal)
            .ThenBy(e => e.Line)
            .Select(e => e.Event)
            .ToList();

        if (events.Count == 0)
            return null;

        var first = events[0];
        var history = new Dictionary<string, List<int>>();
        var frames = new List<AdminReplayFrame>(events.Count);
        foreach (var ev in events)
        {
            if (ev.EventType == "round_end" && ev.Round != null)
            {
                foreach (var kv in ev.Round.TeamScoreAfter)
                {
                    if (!history.TryGetValue(kv.Key, out var totals))
                    {
                        totals = [];
                        history[kv.Key] = totals;
                    }
                    totals.Add(kv.Value);
                }
            }
            frames.Add(ToFrame(ev, CopyHistory(history)));
        }

        return new AdminGameReplay
        {
            GameId = first.GameId,
            RoomCode = first.RoomCode,
            GameMode = ParseGameMode(first.GameMode),
            Frames = frames
        };
    }

    private static Dictionary<string, List<int>> CopyHistory(Dictionary<string, List<int>> source)
    {
        return source.ToDictionary(kv => kv.Key, kv => kv.Value.ToList());
    }

    private string ComputeCacheKey()
    {
        if (!Directory.Exists(_dir))
            return "missing";

        var files = Directory.GetFiles(_dir, "*.jsonl");
        if (files.Length == 0)
            return "empty";

        return string.Join("|", files.OrderBy(f => f, StringComparer.Ordinal).Select(f =>
        {
            var info = new FileInfo(f);
            return $"{info.Name}:{info.Length}:{info.LastWriteTimeUtc.Ticks}";
        }));
    }

    private IEnumerable<ParsedLine> ReadAllEvents()
    {
        if (!Directory.Exists(_dir))
            yield break;

        foreach (var path in Directory.GetFiles(_dir, "*.jsonl").OrderBy(f => f, StringComparer.Ordinal))
        {
            IEnumerable<string> lines;
            try
            {
                using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite);
                using var reader = new StreamReader(stream);
                var all = new List<string>();
                while (reader.ReadLine() is { } line)
                    all.Add(line);
                lines = all;
            }
            catch (Exception ex)
            {
                Log.Warning(ex, "Failed to read game log {Path}", path);
                continue;
            }

            var lineNo = 0;
            foreach (var line in lines)
            {
                lineNo++;
                if (string.IsNullOrWhiteSpace(line))
                    continue;
                GameLogEvent? ev;
                try
                {
                    ev = JsonSerializer.Deserialize<GameLogEvent>(line, JsonOptions);
                }
                catch (Exception ex)
                {
                    Log.Debug(ex, "Skipping malformed game log line {Path}:{Line}", path, lineNo);
                    continue;
                }
                if (ev == null || string.IsNullOrWhiteSpace(ev.GameId))
                    continue;
                yield return new ParsedLine(ev, Path.GetFileName(path), lineNo);
            }
        }
    }

    private static AdminGameLogSummary BuildSummary(IGrouping<string, ParsedLine> group)
    {
        var ordered = group
            .OrderBy(e => e.Event.Ts)
            .ThenBy(e => e.File, StringComparer.Ordinal)
            .ThenBy(e => e.Line)
            .Select(e => e.Event)
            .ToList();

        var first = ordered[0];
        var last = ordered[^1];
        var gameEnd = ordered.LastOrDefault(e => e.EventType == "game_end");
        var seats = ordered
            .Select(e => e.Oracle)
            .FirstOrDefault(o => o is { Seats.Count: > 0 })
            ?.Seats
            .OrderBy(s => s.Seat)
            .ToList() ?? [];

        return new AdminGameLogSummary
        {
            GameId = first.GameId,
            RoomCode = first.RoomCode,
            StartedAt = first.Ts,
            LastEventAt = last.Ts,
            GameMode = ParseGameMode(first.GameMode),
            Players = seats.Select(s => new AdminGamePlayerSummary
            {
                Nickname = DisplayName(s),
                IsBot = s.IsBot,
                Team = ParseTeam(s.Team)
            }).ToList(),
            Finished = gameEnd != null,
            FinalScores = gameEnd?.Game?.FinalScores,
            WinningTeams = gameEnd?.Game?.WinningTeams
        };
    }

    private static AdminReplayFrame ToFrame(GameLogEvent ev, Dictionary<string, List<int>> scoreHistory)
    {
        var oracle = ev.Oracle!;
        var players = BuildPlayers(oracle);
        var bySeat = players.ToDictionary(p => SeatFromConnectionId(p.Player.ConnectionId));
        var names = oracle.Seats.ToDictionary(s => s.Seat, DisplayName);

        var current = ResolveCurrentPlayer(oracle, bySeat);
        var passed = new HashSet<IPlayer>();
        foreach (var seat in oracle.PassedSeats)
        {
            if (bySeat.TryGetValue(seat, out var view) && view.Player is IPlayer player)
                passed.Add(player);
        }

        IPlayer? takeWinner = null;
        if (ParsePhase(ev.Phase) == GamePhase.ShowTable && ev.Trick != null
            && bySeat.TryGetValue(ev.Trick.WinnerSeat, out var winnerView)
            && winnerView.Player is IPlayer winner)
        {
            takeWinner = winner;
        }

        var cardsOnTable = ParseCards(oracle.CardsOnTable);
        var musik = ParseCards(oracle.Musik);
        var teamRoundScores = new Dictionary<Team, int>();
        foreach (var kv in oracle.TeamRoundPoints)
        {
            var team = ParseTeam(kv.Key);
            if (team != null)
                teamRoundScores[team.Value] = kv.Value;
        }

        var spectator = new AdminSpectatorContext
        {
            GameCtx = new GameContext(
                current,
                ParsePhase(ev.Phase),
                cardsOnTable,
                ParseTrump(oracle.Trump),
                oracle.CurrentBet,
                ParseGameMode(ev.GameMode),
                [],
                passed,
                takeWinner
            ),
            Players = players,
            RemainingDeck = musik.Count > 0 ? musik : null,
            TeamRoundScores = teamRoundScores
        };

        return new AdminReplayFrame
        {
            Ts = ev.Ts,
            EventType = ev.EventType,
            RoundIdx = ev.RoundIdx,
            StepIdx = ev.StepIdx,
            Caption = BuildCaption(ev, names),
            LeaderConnectionId = ResolveLeaderConnectionId(oracle),
            Spectator = spectator,
            ScoreHistory = scoreHistory
        };
    }

    private static List<AdminSpectatorPlayerView> BuildPlayers(OracleState oracle)
    {
        return oracle.Seats
            .OrderBy(s => s.Seat)
            .Select(s =>
            {
                var team = ParseTeam(s.Team);
                var total = 0;
                if (team != null && oracle.TeamTotalScores.TryGetValue(team.Value.ToString(), out var score))
                    total = score;
                else if (s.Team != null && oracle.TeamTotalScores.TryGetValue(s.Team, out var named))
                    total = named;

                var player = new HumanPlayer(SeatConnectionId(s.Seat), DisplayName(s), s.PlayerId)
                {
                    IsBot = s.IsBot,
                    Team = team,
                    Hand = ParseCards(s.Hand)
                };

                var stack = new Stack<int>();
                stack.Push(total);
                return new AdminSpectatorPlayerView
                {
                    Player = player,
                    Hand = player.Hand.ToList(),
                    HandCount = player.Hand.Count,
                    Team = team,
                    Score = stack
                };
            })
            .ToList();
    }

    private static IPlayerBase ResolveCurrentPlayer(OracleState oracle, Dictionary<int, AdminSpectatorPlayerView> bySeat)
    {
        foreach (var seat in oracle.TurnQueueSeats)
        {
            if (bySeat.TryGetValue(seat, out var view))
                return view.Player;
        }

        if (bySeat.Count > 0)
            return bySeat[bySeat.Keys.Min()].Player;

        return new HumanPlayer(SeatConnectionId(0), "Seat 0");
    }

    private static string? ResolveLeaderConnectionId(OracleState oracle)
    {
        if (oracle.TableSeats.Count > 0)
            return SeatConnectionId(oracle.TableSeats[0]);
        if (oracle.TurnQueueSeats.Count > 0)
            return SeatConnectionId(oracle.TurnQueueSeats[0]);
        if (oracle.Seats.Count > 0)
            return SeatConnectionId(oracle.Seats.Min(s => s.Seat));
        return SeatConnectionId(0);
    }

    internal static string BuildCaption(GameLogEvent ev, IReadOnlyDictionary<int, string> names)
    {
        string Name(int seat) => names.TryGetValue(seat, out var n) ? n : $"Seat {seat}";

        return ev.EventType switch
        {
            "decision" when ev.Action?.Type == "Bid" => $"{Name(ev.Actor?.Seat ?? -1)} bids {ev.Action.Bid}",
            "decision" when ev.Action?.Type == "Pass" => $"{Name(ev.Actor?.Seat ?? -1)} passes",
            "decision" when ev.Action?.Type == "GiveCard" =>
                $"{Name(ev.Actor?.Seat ?? -1)} gives {ev.Action.Card} to {Name(ev.Action.TargetSeat ?? -1)}",
            "decision" when ev.Action?.Type == "PlayCard" => $"{Name(ev.Actor?.Seat ?? -1)} plays {ev.Action.Card}",
            "trick_end" when ev.Trick != null => $"{Name(ev.Trick.WinnerSeat)} takes the trick (+{ev.Trick.Points})",
            "round_end" => "Round over",
            "game_end" => "Game over",
            "game_start" => "Game start",
            "round_start" => $"Round {ev.RoundIdx + 1} start",
            _ => ev.EventType
        };
    }

    public static string DisplayName(SeatHand seat)
    {
        if (!string.IsNullOrWhiteSpace(seat.Nickname))
            return seat.Nickname;
        return seat.IsBot ? "Bot" : $"Seat {seat.Seat}";
    }

    internal static string SeatConnectionId(int seat) => $"seat-{seat}";

    private static int SeatFromConnectionId(string connectionId)
    {
        if (connectionId.StartsWith("seat-", StringComparison.Ordinal)
            && int.TryParse(connectionId["seat-".Length..], out var seat))
            return seat;
        return 0;
    }

    private static List<ICard> ParseCards(IEnumerable<string> shortNames)
    {
        var cards = new List<ICard>();
        foreach (var name in shortNames)
        {
            if (Card.TryFromShortName(name, out var card))
                cards.Add(card);
        }
        return cards;
    }

    private static GameMode ParseGameMode(string? raw) =>
        Enum.TryParse<GameMode>(raw, true, out var mode) ? mode : GameMode.Siadany;

    private static GamePhase ParsePhase(string? raw) =>
        Enum.TryParse<GamePhase>(raw, true, out var phase) ? phase : GamePhase.Start;

    private static CardSuit ParseTrump(string? raw) =>
        Enum.TryParse<CardSuit>(raw, true, out var suit) ? suit : default;

    private static Team? ParseTeam(string? raw) =>
        Enum.TryParse<Team>(raw, true, out var team) ? team : null;

    private readonly record struct ParsedLine(GameLogEvent Event, string File, int Line);
}

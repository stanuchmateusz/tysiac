using System.Text.Json;
using GameServer.Models.Enums;
using GameServer.Models.impl;
using GameServer.Models.Telemetry;
using GameServer.Services;

namespace GameServer.Test;

public class ReplayLogReaderTests
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull
    };

    [Theory]
    [InlineData("AS", CardRank.As, CardSuit.Spades, 11)]
    [InlineData("10H", CardRank.Ten, CardSuit.Hearts, 10)]
    [InlineData("9C", CardRank.Nine, CardSuit.Clubs, 0)]
    [InlineData("kd", CardRank.King, CardSuit.Diamonds, 4)]
    public void TryFromShortName_ParsesKnownCards(string shortName, CardRank rank, CardSuit suit, int points)
    {
        Assert.True(Card.TryFromShortName(shortName, out var card));
        Assert.Equal(rank, card!.Rank);
        Assert.Equal(suit, card.Suit);
        Assert.Equal((ushort)points, card.Points);
        Assert.Equal(new Card(rank, suit).ShortName, card.ShortName);
    }

    [Theory]
    [InlineData("")]
    [InlineData("X")]
    [InlineData("1H")]
    [InlineData("AHX")]
    public void TryFromShortName_RejectsInvalid(string shortName)
    {
        Assert.False(Card.TryFromShortName(shortName, out _));
    }

    [Fact]
    public void ListGames_EmptyDirectory_ReturnsEmptyAndLoggingFlag()
    {
        using var tmp = new TempLogDir();
        var reader = new ReplayLogReader(tmp.Path, loggingEnabled: false);
        var list = reader.ListGames();
        Assert.False(list.LoggingEnabled);
        Assert.Empty(list.Games);
    }

    [Fact]
    public void ListAndReplay_MergesFilesAndMapsOracle()
    {
        using var tmp = new TempLogDir();
        var gameId = "abc123def4567890abc123def4567890";
        WriteJsonl(Path.Combine(tmp.Path, "2026-10-01.jsonl"),
            Event("game_start", gameId, "ABCD", 0, DateTimeOffset.Parse("2026-10-01T23:59:00Z"),
                phase: "Auction", bet: 100, nickname0: "Ada"));
        WriteJsonl(Path.Combine(tmp.Path, "2026-10-02.jsonl"),
            Event("decision", gameId, "ABCD", 1, DateTimeOffset.Parse("2026-10-02T00:00:01Z"),
                phase: "Playing", bet: 120,
                actorSeat: 2, action: new DecisionAction { Type = "PlayCard", Card = "AH" },
                table: ["KH"], tableSeats: [0], turnQueue: [2, 3, 0, 1],
                trump: "Hearts",
                nickname0: "Ada", nickname2: "Celina"),
            Event("trick_end", gameId, "ABCD", 2, DateTimeOffset.Parse("2026-10-02T00:00:02Z"),
                phase: "ShowTable", bet: 120,
                trick: new TrickOutcome { WinnerSeat = 2, WinnerPlayerId = "p2", Points = 14, Cards = ["KH", "AH"] },
                table: ["KH", "AH"], tableSeats: [0, 2], turnQueue: [3, 0, 1, 2],
                trump: "Hearts",
                nickname0: "Ada", nickname2: "Celina"),
            Event("game_end", gameId, "ABCD", 3, DateTimeOffset.Parse("2026-10-02T00:01:00Z"),
                phase: "GameOver", bet: 120,
                game: new GameOutcome
                {
                    FinalScores = new Dictionary<string, int> { ["Team1"] = 800, ["Team2"] = 120 },
                    WinningTeams = ["Team1"]
                },
                nickname0: "Ada", nickname2: "Celina"));

        var reader = new ReplayLogReader(tmp.Path);
        var list = reader.ListGames();
        var summary = Assert.Single(list.Games);
        Assert.Equal(gameId, summary.GameId);
        Assert.Equal("ABCD", summary.RoomCode);
        Assert.True(summary.Finished);
        Assert.Equal(GameMode.Siadany, summary.GameMode);
        Assert.Equal("Ada", summary.Players[0].Nickname);
        Assert.Contains("Team1", summary.WinningTeams!);

        var replay = reader.GetReplay(gameId);
        Assert.NotNull(replay);
        Assert.Equal(4, replay!.Frames.Count);

        var play = replay.Frames[1];
        Assert.Equal("Celina plays AH", play.Caption);
        Assert.Equal("seat-0", play.LeaderConnectionId);
        Assert.Equal(GamePhase.Playing, play.Spectator.GameCtx.GamePhase);
        Assert.Equal("seat-2", play.Spectator.GameCtx.CurrentPlayer.ConnectionId);
        Assert.Equal(CardSuit.Hearts, play.Spectator.GameCtx.TrumpSuit);
        Assert.Equal("KH", play.Spectator.GameCtx.CardsOnTable.Single().ShortName);
        Assert.Contains(play.Spectator.Players[0].Hand, c => c.ShortName == "AS");

        var trick = replay.Frames[2];
        Assert.Equal("Celina takes the trick (+14)", trick.Caption);
        Assert.Equal(GamePhase.ShowTable, trick.Spectator.GameCtx.GamePhase);
        Assert.Equal("seat-2", trick.Spectator.GameCtx.TakeWinner?.ConnectionId);
        Assert.Equal("seat-0", trick.LeaderConnectionId);

        Assert.Equal("Game over", replay.Frames[3].Caption);
    }

    [Fact]
    public void GetReplay_ScoreHistoryGrowsOnRoundEnd()
    {
        using var tmp = new TempLogDir();
        var gameId = "scorehistory00000000000000000000";
        WriteJsonl(Path.Combine(tmp.Path, "2026-10-02.jsonl"),
            Event("round_start", gameId, "ABCD", 0, DateTimeOffset.Parse("2026-10-02T00:00:00Z"), phase: "Auction", bet: 100),
            Event("round_end", gameId, "ABCD", 1, DateTimeOffset.Parse("2026-10-02T00:05:00Z"), phase: "Auction", bet: 100,
                roundOutcome: new RoundOutcome
                {
                    TeamScoreAfter = new Dictionary<string, int> { ["Team1"] = 120, ["Team2"] = 0 }
                }),
            Event("round_end", gameId, "ABCD", 2, DateTimeOffset.Parse("2026-10-02T00:10:00Z"), phase: "GameOver", bet: 110,
                roundOutcome: new RoundOutcome
                {
                    TeamScoreAfter = new Dictionary<string, int> { ["Team1"] = 240, ["Team2"] = 60 }
                }));

        var replay = new ReplayLogReader(tmp.Path).GetReplay(gameId);
        Assert.NotNull(replay);
        Assert.Empty(replay!.Frames[0].ScoreHistory);
        Assert.Equal(new[] { 120 }, replay.Frames[1].ScoreHistory["Team1"]);
        Assert.Equal(new[] { 120, 240 }, replay.Frames[2].ScoreHistory["Team1"]);
        Assert.Equal(new[] { 0, 60 }, replay.Frames[2].ScoreHistory["Team2"]);
    }

    [Fact]
    public void DisplayName_FallsBackWithoutNickname()
    {
        Assert.Equal("Seat 1", ReplayLogReader.DisplayName(new SeatHand { Seat = 1, IsBot = false }));
        Assert.Equal("Bot", ReplayLogReader.DisplayName(new SeatHand { Seat = 2, IsBot = true }));
        Assert.Equal("Marek", ReplayLogReader.DisplayName(new SeatHand { Seat = 0, Nickname = "Marek" }));
    }

    private static GameLogEvent Event(
        string type,
        string gameId,
        string room,
        int step,
        DateTimeOffset ts,
        string phase,
        int bet,
        int? actorSeat = null,
        DecisionAction? action = null,
        TrickOutcome? trick = null,
        GameOutcome? game = null,
        List<string>? table = null,
        List<int>? tableSeats = null,
        List<int>? turnQueue = null,
        string? trump = null,
        string? nickname0 = null,
        string? nickname2 = null,
        RoundOutcome? roundOutcome = null)
    {
        return new GameLogEvent
        {
            EventType = type,
            Ts = ts,
            GameId = gameId,
            RoomCode = room,
            StepIdx = step,
            GameMode = "Siadany",
            Phase = phase,
            Actor = actorSeat is int seat
                ? new ActorSnapshot { Seat = seat, PlayerId = $"p{seat}", Team = "Team1" }
                : null,
            Action = action,
            Trick = trick,
            Round = roundOutcome,
            Game = game,
            Oracle = new OracleState
            {
                Seats =
                [
                    new SeatHand
                    {
                        Seat = 0, PlayerId = "p0", Nickname = nickname0, Team = "Team1",
                        Hand = ["AS", "10H"]
                    },
                    new SeatHand
                    {
                        Seat = 1, PlayerId = "p1", Team = "Team2", IsBot = true,
                        Hand = ["9C"]
                    },
                    new SeatHand
                    {
                        Seat = 2, PlayerId = "p2", Nickname = nickname2, Team = "Team1",
                        Hand = ["AH", "QH"]
                    },
                    new SeatHand
                    {
                        Seat = 3, PlayerId = "p3", Team = "Team2",
                        Hand = ["KD"]
                    }
                ],
                CardsOnTable = table ?? [],
                TableSeats = tableSeats ?? [],
                Trump = trump,
                CurrentBet = bet,
                TurnQueueSeats = turnQueue ?? [0, 1, 2, 3],
                TeamRoundPoints = new Dictionary<string, int> { ["Team1"] = 0, ["Team2"] = 0 },
                TeamTotalScores = new Dictionary<string, int> { ["Team1"] = 0, ["Team2"] = 0 }
            }
        };
    }

    private static void WriteJsonl(string path, params GameLogEvent[] events)
    {
        using var writer = new StreamWriter(path);
        foreach (var ev in events)
            writer.WriteLine(JsonSerializer.Serialize(ev, JsonOptions));
    }

    private sealed class TempLogDir : IDisposable
    {
        public string Path { get; } = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "tysiac-replay-" + Guid.NewGuid().ToString("N"));

        public TempLogDir() => Directory.CreateDirectory(Path);

        public void Dispose()
        {
            try { Directory.Delete(Path, true); }
            catch { /* temp cleanup */ }
        }
    }
}

using System.Net;
using System.Text;
using GameServer.Data;
using GameServer.Models;
using GameServer.Services;
using GameServer.Services.Auth;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;

namespace GameServer.Test;

public class MatchHistoryTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly AppDbContext _db;

    public MatchHistoryTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options;
        _db = new AppDbContext(options);
        _db.Database.EnsureCreated();
    }

    [Fact]
    public void Record_IsIdempotent_AndRankingIgnoresGuestsAndBots()
    {
        var account = new UserAccount
        {
            Id = Guid.NewGuid(),
            DisplayName = "Ala",
            CreatedAt = DateTimeOffset.UtcNow
        };
        _db.Users.Add(account);
        _db.SaveChanges();

        var draft = new FinishedMatchDraft
        {
            GameId = "game-1",
            RoomCode = "ABCD",
            GameMode = "Siadany",
            Seats =
            [
                Seat(account.Id.ToString(), "Ala", "Team1", 1000, winner: true, bot: false, seat: 0),
                Seat(Guid.NewGuid().ToString(), "Gosc", "Team2", 200, winner: false, bot: false, seat: 1),
                Seat(Guid.NewGuid().ToString(), "Bot", "Team2", 200, winner: false, bot: true, seat: 2)
            ]
        };

        MatchHistoryService.Record(_db, draft);
        MatchHistoryService.Record(_db, draft);

        Assert.Equal(1, _db.FinishedGames.Count());
        Assert.Equal(3, _db.FinishedGameSeats.Count());
        Assert.Equal(account.Id, _db.FinishedGameSeats.Single(s => s.Nickname == "Ala").UserId);
        Assert.Null(_db.FinishedGameSeats.Single(s => s.Nickname == "Gosc").UserId);
        Assert.Null(_db.FinishedGameSeats.Single(s => s.IsBot).UserId);

        var ranking = _db.FinishedGameSeats
            .Where(s => s.UserId != null && !s.IsBot)
            .ToList();
        Assert.Single(ranking);
        Assert.True(ranking[0].IsWinner);
        Assert.Equal(1000, ranking[0].FinalScore);
    }

    private static FinishedSeatDraft Seat(string playerId, string nickname, string team, int score, bool winner, bool bot, int seat) =>
        new()
        {
            PlayerId = playerId,
            Nickname = nickname,
            Team = team,
            FinalScore = score,
            IsWinner = winner,
            IsBot = bot,
            Seat = seat
        };

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }
}

public class DiscordAccountTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly AppDbContext _db;

    public DiscordAccountTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options;
        _db = new AppDbContext(options);
        _db.Database.EnsureCreated();
    }

    [Fact]
    public async Task Complete_CreatesAccountFromDiscordProfile()
    {
        var login = Login("""{"id":"42","username":"Ala","avatar":"hash"}""");

        var result = await login.CompleteAsync("token", null);

        Assert.Equal(DiscordLinkStatus.Created, result.Status);
        Assert.NotNull(result.User);
        Assert.Equal("42", result.User!.DiscordUserId);
        Assert.Equal("Ala", result.User.DisplayName);
        Assert.Equal("https://cdn.discordapp.com/avatars/42/hash.png", result.User.Avatar);
        Assert.Equal(1, _db.Users.Count());
    }

    [Fact]
    public async Task Complete_LinksDiscordToCurrentAccount()
    {
        var passkeyUser = new UserAccount
        {
            Id = Guid.NewGuid(),
            DisplayName = "Ola",
            CreatedAt = DateTimeOffset.UtcNow
        };
        _db.Users.Add(passkeyUser);
        _db.SaveChanges();

        var login = Login("""{"id":"99","username":"ola.discord","avatar":null}""");
        var result = await login.CompleteAsync("token", passkeyUser.Id);

        Assert.Equal(DiscordLinkStatus.Linked, result.Status);
        Assert.Equal(passkeyUser.Id, result.User!.Id);
        Assert.Equal("99", _db.Users.Single().DiscordUserId);
        Assert.Equal("Ola", result.User.DisplayName);
    }

    [Fact]
    public async Task Complete_ReturnsConflictWhenDiscordBelongsToSomeoneElse()
    {
        var owner = new UserAccount
        {
            Id = Guid.NewGuid(),
            DisplayName = "Ala",
            DiscordUserId = "99",
            CreatedAt = DateTimeOffset.UtcNow
        };
        var current = new UserAccount
        {
            Id = Guid.NewGuid(),
            DisplayName = "Ola",
            CreatedAt = DateTimeOffset.UtcNow
        };
        _db.Users.AddRange(owner, current);
        _db.SaveChanges();

        var login = Login("""{"id":"99","username":"Ala","avatar":null}""");
        var result = await login.CompleteAsync("token", current.Id);

        Assert.Equal(DiscordLinkStatus.Conflict, result.Status);
        Assert.Null(_db.Users.Single(u => u.Id == current.Id).DiscordUserId);
    }

    private DiscordLogin Login(string body)
    {
        var handler = new StubHandler(body);
        var client = new DiscordUserClient(new HttpClient(handler));
        return new DiscordLogin(client, new DiscordAccountLinker(_db));
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }

    private sealed class StubHandler(string body) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Assert.Equal("https://discord.com/api/users/@me", request.RequestUri?.ToString());
            Assert.Equal("Bearer", request.Headers.Authorization?.Scheme);
            Assert.Equal("token", request.Headers.Authorization?.Parameter);
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(body, Encoding.UTF8, "application/json")
            });
        }
    }
}

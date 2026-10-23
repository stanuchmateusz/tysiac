using System.Net;
using System.Text;
using GameServer.Data;
using GameServer.Models;
using GameServer.Services;
using GameServer.Services.Auth;
using Microsoft.AspNetCore.Http;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;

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

public class PasswordAuthTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly AppDbContext _db;
    private readonly PasswordService _passwords = new();

    public PasswordAuthTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options;
        _db = new AppDbContext(options);
        _db.Database.EnsureCreated();
    }

    [Fact]
    public void PasswordService_HashesAndVerifiesCorrectly()
    {
        var user = new UserAccount { Id = Guid.NewGuid(), DisplayName = "Janek" };
        var hash = _passwords.HashPassword(user, "SuperSecret123");
        user.PasswordHash = hash;

        Assert.True(_passwords.VerifyPassword(user, "SuperSecret123"));
        Assert.False(_passwords.VerifyPassword(user, "WrongPassword"));
        Assert.False(_passwords.VerifyPassword(user, ""));
    }

    [Fact]
    public async Task AccountService_UpdateDisplayName_RejectsDuplicatesCaseInsensitive()
    {
        var accountService = new AccountService(_db);
        var u1 = new UserAccount { Id = Guid.NewGuid(), DisplayName = "Marek", CreatedAt = DateTimeOffset.UtcNow };
        var u2 = new UserAccount { Id = Guid.NewGuid(), DisplayName = "Piotr", CreatedAt = DateTimeOffset.UtcNow };
        _db.Users.AddRange(u1, u2);
        await _db.SaveChangesAsync();

        var success = await accountService.UpdateDisplayNameAsync(u2, "marek");
        Assert.False(success);
        Assert.Equal("Piotr", u2.DisplayName);

        var validUpdate = await accountService.UpdateDisplayNameAsync(u2, "Piotrek");
        Assert.True(validUpdate);
        Assert.Equal("Piotrek", u2.DisplayName);
    }

    [Fact]
    public async Task AccountService_UpdateEmail_ValidatesFormatAndRejectsDuplicates()
    {
        var accountService = new AccountService(_db);
        var u1 = new UserAccount { Id = Guid.NewGuid(), DisplayName = "Marek", Email = "marek@test.com", CreatedAt = DateTimeOffset.UtcNow };
        var u2 = new UserAccount { Id = Guid.NewGuid(), DisplayName = "Piotr", CreatedAt = DateTimeOffset.UtcNow };
        _db.Users.AddRange(u1, u2);
        await _db.SaveChangesAsync();

        var invalidEmail = await accountService.UpdateEmailAsync(u2, "invalid-email");
        Assert.False(invalidEmail);

        var duplicateEmail = await accountService.UpdateEmailAsync(u2, "marek@test.com");
        Assert.False(duplicateEmail);

        var validEmail = await accountService.UpdateEmailAsync(u2, "piotr@test.com");
        Assert.True(validEmail);
        Assert.Equal("piotr@test.com", u2.Email);
    }

    [Fact]
    public async Task AccountService_UpdateAvatar_SetsAndClearsAvatar()
    {
        var accountService = new AccountService(_db);
        var user = new UserAccount { Id = Guid.NewGuid(), DisplayName = "Anna", CreatedAt = DateTimeOffset.UtcNow };
        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var setSuccess = await accountService.UpdateAvatarAsync(user, "fox");
        Assert.True(setSuccess);
        Assert.Equal("fox", user.Avatar);

        var clearSuccess = await accountService.UpdateAvatarAsync(user, null);
        Assert.True(clearSuccess);
        Assert.Null(user.Avatar);

        var whitespaceClear = await accountService.UpdateAvatarAsync(user, "   ");
        Assert.True(whitespaceClear);
        Assert.Null(user.Avatar);
    }

    [Fact]
    public async Task AccountService_DeleteAccount_RemovesUserPasskeysAndAnonymizesSeats()
    {
        var accountService = new AccountService(_db);
        var user = new UserAccount { Id = Guid.NewGuid(), DisplayName = "Tomek", CreatedAt = DateTimeOffset.UtcNow };
        _db.Users.Add(user);
        await _db.SaveChangesAsync();

        var passkey = new PasskeyCredential
        {
            Id = Guid.NewGuid(),
            UserId = user.Id,
            CredentialId = [1, 2, 3],
            PublicKey = [4, 5, 6],
            CreatedAt = DateTimeOffset.UtcNow
        };
        _db.PasskeyCredentials.Add(passkey);

        var game = new FinishedGame
        {
            Id = Guid.NewGuid(),
            GameId = "game-delete-test",
            RoomCode = "DEL1",
            GameMode = "Siadany",
            EndedAt = DateTimeOffset.UtcNow
        };
        _db.FinishedGames.Add(game);

        var seat = new FinishedGameSeat
        {
            Id = Guid.NewGuid(),
            FinishedGameId = game.Id,
            PlayerId = user.Id.ToString(),
            Nickname = "Tomek",
            Team = "Team1",
            FinalScore = 1000,
            IsWinner = true,
            IsBot = false,
            Seat = 0,
            UserId = user.Id
        };
        _db.FinishedGameSeats.Add(seat);
        await _db.SaveChangesAsync();

        await accountService.DeleteAccountAsync(user);

        Assert.Null(await _db.Users.FindAsync(user.Id));
        Assert.Empty(await _db.PasskeyCredentials.Where(p => p.UserId == user.Id).ToListAsync());
        var updatedSeat = await _db.FinishedGameSeats.FindAsync(seat.Id);
        Assert.NotNull(updatedSeat);
        Assert.Null(updatedSeat.UserId);
        Assert.Equal("Tomek", updatedSeat.Nickname);
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }
}

public class GoogleAccountTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly AppDbContext _db;

    public GoogleAccountTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options;
        _db = new AppDbContext(options);
        _db.Database.EnsureCreated();
    }

    [Fact]
    public async Task LinkAsync_CreatesAccountFromGoogleIdentity()
    {
        var linker = new GoogleAccountLinker(_db);
        var identity = new GoogleIdentity("g-123", "jan@gmail.com", "Jan Kowalski", "https://photo.jpg");

        var result = await linker.LinkAsync(identity, null);

        Assert.Equal(GoogleLinkStatus.Created, result.Status);
        Assert.NotNull(result.User);
        Assert.Equal("g-123", result.User!.GoogleSubjectId);
        Assert.Equal("jan@gmail.com", result.User.Email);
        Assert.Equal("https://photo.jpg", result.User.Avatar);
        Assert.Equal(1, _db.Users.Count());
    }

    [Fact]
    public async Task LinkAsync_LinksToExistingAccountWithMatchingEmail()
    {
        var existing = new UserAccount
        {
            Id = Guid.NewGuid(),
            DisplayName = "Jan",
            Email = "jan@gmail.com",
            CreatedAt = DateTimeOffset.UtcNow
        };
        _db.Users.Add(existing);
        await _db.SaveChangesAsync();

        var linker = new GoogleAccountLinker(_db);
        var identity = new GoogleIdentity("g-456", "jan@gmail.com", "Jan", "https://photo.jpg");

        var result = await linker.LinkAsync(identity, null);

        Assert.Equal(GoogleLinkStatus.SignedIn, result.Status);
        Assert.Equal(existing.Id, result.User!.Id);
        Assert.Equal("g-456", result.User.GoogleSubjectId);
        Assert.Equal(1, _db.Users.Count());
    }

    [Fact]
    public async Task LinkAsync_LinksGoogleToCurrentAccount()
    {
        var current = new UserAccount
        {
            Id = Guid.NewGuid(),
            DisplayName = "Zosia",
            CreatedAt = DateTimeOffset.UtcNow
        };
        _db.Users.Add(current);
        await _db.SaveChangesAsync();

        var linker = new GoogleAccountLinker(_db);
        var identity = new GoogleIdentity("g-789", "zosia@gmail.com", "Zosia", null);

        var result = await linker.LinkAsync(identity, current.Id);

        Assert.Equal(GoogleLinkStatus.Linked, result.Status);
        Assert.Equal(current.Id, result.User!.Id);
        Assert.Equal("g-789", _db.Users.Single().GoogleSubjectId);
        Assert.Equal("zosia@gmail.com", _db.Users.Single().Email);
    }

    [Fact]
    public async Task LinkAsync_ReturnsConflictWhenGoogleBelongsToSomeoneElse()
    {
        var owner = new UserAccount
        {
            Id = Guid.NewGuid(),
            DisplayName = "Owner",
            GoogleSubjectId = "g-999",
            CreatedAt = DateTimeOffset.UtcNow
        };
        var other = new UserAccount
        {
            Id = Guid.NewGuid(),
            DisplayName = "Other",
            CreatedAt = DateTimeOffset.UtcNow
        };
        _db.Users.AddRange(owner, other);
        await _db.SaveChangesAsync();

        var linker = new GoogleAccountLinker(_db);
        var identity = new GoogleIdentity("g-999", "owner@gmail.com", "Owner", null);

        var result = await linker.LinkAsync(identity, other.Id);

        Assert.Equal(GoogleLinkStatus.Conflict, result.Status);
        Assert.Null(_db.Users.Single(u => u.Id == other.Id).GoogleSubjectId);
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
    }
}

public class PasskeyAccountTests : IDisposable
{
    private readonly SqliteConnection _connection;
    private readonly AppDbContext _db;
    private readonly IMemoryCache _cache;
    private readonly WebAuthnFactory _factory;
    private readonly PasskeyService _service;

    public PasskeyAccountTests()
    {
        _connection = new SqliteConnection("Data Source=:memory:");
        _connection.Open();
        var options = new DbContextOptionsBuilder<AppDbContext>().UseSqlite(_connection).Options;
        _db = new AppDbContext(options);
        _db.Database.EnsureCreated();

        _cache = new MemoryCache(new MemoryCacheOptions());

        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["WEBAUTHN_RP_ID"] = "tysiac.crabdance.com",
                ["WEBAUTHN_RP_NAME"] = "Tysiac",
                ["WEBAUTHN_ORIGINS"] = "https://tysiac.crabdance.com"
            })
            .Build();

        var httpContext = new DefaultHttpContext();
        httpContext.Request.Host = new HostString("tysiac.crabdance.com");
        httpContext.Request.Headers.Origin = "https://tysiac.crabdance.com";
        var accessor = new HttpContextAccessor { HttpContext = httpContext };
        _factory = new WebAuthnFactory(accessor, config);
        _service = new PasskeyService(_db, _cache, _factory);
    }

    [Fact]
    public async Task BeginRegistrationAsync_ForExistingGoogleUser_CreatesOptionsWithCorrectUser()
    {
        var googleUser = new UserAccount
        {
            Id = Guid.NewGuid(),
            DisplayName = "Mateusz",
            Email = "mateusz@example.com",
            GoogleSubjectId = "g-12345",
            CreatedAt = DateTimeOffset.UtcNow
        };
        _db.Users.Add(googleUser);
        await _db.SaveChangesAsync();

        var result = await _service.BeginRegistrationAsync("", googleUser.Id);

        Assert.NotNull(result);
        Assert.NotNull(result.Creation);
        Assert.Equal("Mateusz", result.Creation.User.Name);
        Assert.Equal(googleUser.Id.ToByteArray(), result.Creation.User.Id);
        Assert.Empty(result.Creation.ExcludeCredentials);
    }

    [Fact]
    public async Task BeginRegistrationAsync_WhenUserNotFound_ThrowsPasskeyException()
    {
        await Assert.ThrowsAsync<PasskeyException>(() => _service.BeginRegistrationAsync("", Guid.NewGuid()));
    }

    public void Dispose()
    {
        _db.Dispose();
        _connection.Dispose();
        _cache.Dispose();
    }
}

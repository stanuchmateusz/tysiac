using GameServer.Models;
using GameServer.Models.Context;
using GameServer.Models.Enums;
using GameServer.Models.impl;
using GameServer.Services;
using Xunit;

using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;

namespace GameServer.Test;

public class RematchAndShuffleTests
{
    private static HumanPlayer CreatePlayer(string id, string name) =>
        new(id, name, id, null);

    [Fact]
    public async Task TestSignOutCookieHeaders()
    {
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
            .AddCookie(options =>
            {
                options.Cookie.Name = "tysiac_auth";
                options.Cookie.HttpOnly = true;
                options.Cookie.Path = "/";
                options.Cookie.SameSite = SameSiteMode.None;
                options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
                options.Cookie.Extensions.Add("Partitioned");
            });

        var sp = services.BuildServiceProvider();
        var context = new DefaultHttpContext { RequestServices = sp };
        context.Request.Scheme = "https";

        await context.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);

        var setCookies = context.Response.Headers.SetCookie.ToArray();
        Assert.NotEmpty(setCookies);
        Assert.Contains(setCookies, sc => sc != null && sc.Contains("tysiac_auth=") && sc.Contains("expires="));
    }

    [Fact]
    public void LobbyService_Shuffle_Siadany_DistributesPlayersBetweenTeams()
    {
        var p1 = CreatePlayer("c1", "Player1");
        var p2 = CreatePlayer("c2", "Player2");
        var p3 = CreatePlayer("c3", "Player3");
        var p4 = CreatePlayer("c4", "Player4");

        var lobby = new LobbyService("ROOM1", p1);
        lobby.AddPlayer(p2);
        lobby.AddPlayer(p3);
        lobby.AddPlayer(p4);

        lobby.Shuffle();

        var ctx = lobby.GetContext();
        Assert.Equal(4, ctx.Players.Count);
        Assert.Equal(2, ctx.Team1.Count);
        Assert.Equal(2, ctx.Team2.Count);
        Assert.Equal(p1.Id, ctx.Host.Id); // Host remains the same
    }

    [Fact]
    public void LobbyService_Shuffle_Standard_ShufflesPlayerList()
    {
        var p1 = CreatePlayer("c1", "Player1");
        var p2 = CreatePlayer("c2", "Player2");
        var p3 = CreatePlayer("c3", "Player3");

        var lobby = new LobbyService("ROOM1", p1);
        lobby.UpdateGameSettings(new GameSettings { GameMode = GameMode.Standard });
        lobby.AddPlayer(p2);
        lobby.AddPlayer(p3);

        lobby.Shuffle();

        var ctx = lobby.GetContext();
        Assert.Equal(3, ctx.Players.Count);
        Assert.Contains(p1, ctx.Players);
        Assert.Contains(p2, ctx.Players);
        Assert.Contains(p3, ctx.Players);
    }

    [Fact]
    public void LobbyService_Shuffle_WithOnePlayer_DoesNothing()
    {
        var p1 = CreatePlayer("c1", "Player1");
        var lobby = new LobbyService("ROOM1", p1);

        lobby.Shuffle();

        var ctx = lobby.GetContext();
        Assert.Single(ctx.Players);
        Assert.Empty(ctx.Team1);
        Assert.Empty(ctx.Team2);
    }

    [Fact]
    public void GameService_RematchVoting_SingleHuman_TriggersImmediately()
    {
        var p1 = CreatePlayer("c1", "Human");
        var b1 = new AIPlayer("BOT 1");
        var b2 = new AIPlayer("BOT 2");
        var b3 = new AIPlayer("BOT 3");

        var lobby = new LobbyContext("ROOM1", [p1, b1, b2, b3], [p1, b1], [b2, b3], new GameSettings());
        var game = new GameService(lobby);

        var (state, canTrigger) = game.VoteRematch(p1, true);

        Assert.Equal(1, state.VotesNeeded);
        Assert.Equal(1, state.VotesCount);
        Assert.True(canTrigger);
        Assert.Contains(p1.Id, state.VotedPlayerIds);
    }

    [Fact]
    public void GameService_RematchVoting_MultipleHumans_RequiresAllVotes()
    {
        var p1 = CreatePlayer("c1", "Human1");
        var p2 = CreatePlayer("c2", "Human2");
        var b1 = new AIPlayer("BOT 1");
        var b2 = new AIPlayer("BOT 2");

        var lobby = new LobbyContext("ROOM1", [p1, p2, b1, b2], [p1, b1], [p2, b2], new GameSettings());
        var game = new GameService(lobby);

        // First player votes yes
        var (state1, canTrigger1) = game.VoteRematch(p1, true);
        Assert.Equal(2, state1.VotesNeeded);
        Assert.Equal(1, state1.VotesCount);
        Assert.False(canTrigger1);

        // Player 2 declines
        var (state2, canTrigger2) = game.VoteRematch(p2, false);
        Assert.Equal(2, state2.VotesNeeded);
        Assert.Equal(1, state2.VotesCount);
        Assert.False(canTrigger2);
        Assert.Contains(p2.Id, state2.DeclinedPlayerIds);

        // Player 2 changes mind and votes yes
        var (state3, canTrigger3) = game.VoteRematch(p2, true);
        Assert.Equal(2, state3.VotesNeeded);
        Assert.Equal(2, state3.VotesCount);
        Assert.True(canTrigger3);
        Assert.DoesNotContain(p2.Id, state3.DeclinedPlayerIds);
        Assert.Contains(p2.Id, state3.VotedPlayerIds);
    }

    [Fact]
    public void GameService_RematchVoting_CancelVote_RemovesFromVotes()
    {
        var p1 = CreatePlayer("c1", "Human1");
        var p2 = CreatePlayer("c2", "Human2");
        var b1 = new AIPlayer("BOT 1");
        var b2 = new AIPlayer("BOT 2");

        var lobby = new LobbyContext("ROOM1", [p1, p2, b1, b2], [p1, b1], [p2, b2], new GameSettings());
        var game = new GameService(lobby);

        game.VoteRematch(p1, true);
        var state = game.CancelRematchVote(p1);

        Assert.Equal(0, state.VotesCount);
        Assert.DoesNotContain(p1.Id, state.VotedPlayerIds);
    }

    [Fact]
    public void GameService_RematchVoting_PlayerLeaves_TriggersWhenRemainingAgree()
    {
        var p1 = CreatePlayer("c1", "Human1");
        var p2 = CreatePlayer("c2", "Human2");
        var b1 = new AIPlayer("BOT 1");
        var b2 = new AIPlayer("BOT 2");

        var lobby = new LobbyContext("ROOM1", [p1, p2, b1, b2], [p1, b1], [p2, b2], new GameSettings());
        var game = new GameService(lobby);

        // Player 1 votes yes
        game.VoteRematch(p1, true);

        // Player 2 abandons/leaves
        game.AbandoneGame(p2);
        var (state, canTrigger) = game.CheckRematchAfterPlayerLeft(p2);

        Assert.Equal(1, state.VotesNeeded);
        Assert.Equal(1, state.VotesCount);
        Assert.True(canTrigger);
    }
}

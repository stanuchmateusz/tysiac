using GameServer.Models;
using GameServer.Models.impl;
using GameServer.Services;
using Microsoft.AspNetCore.SignalR;
using Xunit;

namespace GameServer.Test;

public class LobbyPasswordTests
{
    private static HumanPlayer CreatePlayer(string id, string name) =>
        new(id, name, id, null);

    [Fact]
    public void CreateRoom_WithPassword_SetsHasPasswordAndSummary()
    {
        var lobbyManager = new LobbyManager();
        var host = CreatePlayer("conn1", "HostPlayer");

        var code = lobbyManager.CreateRoom(host, isPublic: true, password: "SecretPassword123");
        var lobby = lobbyManager.GetRoom(code);

        Assert.True(lobby.HasPassword);
        Assert.Equal("SecretPassword123", lobby.Password);
        Assert.True(lobby.GetContext().HasPassword);

        var publicSummary = lobby.ToPublicSummary();
        Assert.True(publicSummary.HasPassword);

        var adminSummary = lobby.ToAdminSummary();
        Assert.True(adminSummary.HasPassword);
    }

    [Fact]
    public void CreateRoom_WithoutPassword_HasPasswordIsFalse()
    {
        var lobbyManager = new LobbyManager();
        var host = CreatePlayer("conn1", "HostPlayer");

        var code = lobbyManager.CreateRoom(host, isPublic: true, password: null);
        var lobby = lobbyManager.GetRoom(code);

        Assert.False(lobby.HasPassword);
        Assert.Null(lobby.Password);
        Assert.False(lobby.GetContext().HasPassword);
        Assert.False(lobby.ToPublicSummary().HasPassword);

        var guest = CreatePlayer("conn2", "GuestPlayer");
        lobbyManager.JoinRoom(code, guest); // Should not throw
        Assert.Equal(2, lobby.GetContext().Players.Count);
    }

    [Fact]
    public void JoinRoom_PasswordProtected_RequiresPassword()
    {
        var lobbyManager = new LobbyManager();
        var host = CreatePlayer("conn1", "HostPlayer");
        var code = lobbyManager.CreateRoom(host, isPublic: true, password: "MyPassword");

        var guest = CreatePlayer("conn2", "GuestPlayer");

        var exNoPass = Assert.Throws<HubException>(() => lobbyManager.JoinRoom(code, guest));
        Assert.Equal("Room requires a password", exNoPass.Message);

        var exEmptyPass = Assert.Throws<HubException>(() => lobbyManager.JoinRoom(code, guest, "   "));
        Assert.Equal("Room requires a password", exEmptyPass.Message);
    }

    [Fact]
    public void JoinRoom_PasswordProtected_ThrowsOnInvalidPassword()
    {
        var lobbyManager = new LobbyManager();
        var host = CreatePlayer("conn1", "HostPlayer");
        var code = lobbyManager.CreateRoom(host, isPublic: true, password: "MyPassword");

        var guest = CreatePlayer("conn2", "GuestPlayer");

        var exWrongPass = Assert.Throws<HubException>(() => lobbyManager.JoinRoom(code, guest, "WrongPassword"));
        Assert.Equal("Invalid room password", exWrongPass.Message);
    }

    [Fact]
    public void JoinRoom_PasswordProtected_SucceedsOnCorrectPassword()
    {
        var lobbyManager = new LobbyManager();
        var host = CreatePlayer("conn1", "HostPlayer");
        var code = lobbyManager.CreateRoom(host, isPublic: true, password: "MyPassword");

        var guest = CreatePlayer("conn2", "GuestPlayer");

        lobbyManager.JoinRoom(code, guest, "MyPassword");
        var lobby = lobbyManager.GetRoom(code);

        Assert.Equal(2, lobby.GetContext().Players.Count);
    }

    [Fact]
    public void SetPassword_TooLong_ThrowsHubException()
    {
        var host = CreatePlayer("conn1", "HostPlayer");
        var lobbyService = new LobbyService("TEST1234", host);

        var longPassword = new string('a', 33);
        var ex = Assert.Throws<HubException>(() => lobbyService.SetPassword(longPassword));
        Assert.Equal("Password too long", ex.Message);
    }

    [Fact]
    public void SetLobbyPassword_CanUpdateAndClearPassword()
    {
        var lobbyManager = new LobbyManager();
        var host = CreatePlayer("conn1", "HostPlayer");
        var code = lobbyManager.CreateRoom(host, isPublic: true);
        var lobby = lobbyManager.GetRoom(code);

        Assert.False(lobby.HasPassword);

        // Host sets password
        lobbyManager.SetLobbyPassword(code, "NewSecret1");
        Assert.True(lobby.HasPassword);
        Assert.Equal("NewSecret1", lobby.Password);
        Assert.True(lobby.GetContext().HasPassword);

        // Guest joins with wrong password -> fails
        var guest1 = CreatePlayer("conn2", "Guest1");
        Assert.Throws<HubException>(() => lobbyManager.JoinRoom(code, guest1, "Wrong"));

        // Host clears password
        lobbyManager.SetLobbyPassword(code, null);
        Assert.False(lobby.HasPassword);
        Assert.Null(lobby.Password);
        Assert.False(lobby.GetContext().HasPassword);

        // Guest can now join without password
        lobbyManager.JoinRoom(code, guest1);
        Assert.Equal(2, lobby.GetContext().Players.Count);
    }
}

using GameServer.Models;
using GameServer.Models.Context;
using GameServer.Models.impl;
using GameServer.Models.Enums;
using GameServer.Utils;
using Microsoft.AspNetCore.SignalR;

namespace GameServer.Services;

/// <summary>
/// LobbyService manages the lobby context, including player management, team assignments, and game settings.
/// It provides methods to add, remove, and manage players, as well as to check lobby readiness.
/// </summary>
/// <remarks>
/// This service is responsible for maintaining the state of the lobby, including player lists, team compositions,
/// and game settings. It also handles player bans and team assignments.
/// </remarks>
/// <exception cref="InvalidOperationException">Thrown when attempting to kick a player who is already banned.</exception>
/// <exception cref="ArgumentException">Thrown when an invalid suit is provided for trump points.</exception>
/// <exception cref="ArgumentNullException">Thrown when a null collection is provided where a non-null collection is expected.</exception>
/// <seealso cref="LobbyContext"/>
public class LobbyService(string code, IPlayer host)
{
    private LobbyContext Context { get; } = new LobbyContext(code, [host], [], [], new GameSettings());
    private readonly HashSet<String> BannedPlayers = [];
    private string? _password;

    public string? Password => _password;
    public bool HasPassword => !string.IsNullOrEmpty(_password);

    public void SetPassword(string? password)
    {
        if (password != null && password.Length > 32)
            throw new HubException("Password too long");

        _password = string.IsNullOrWhiteSpace(password) ? null : password.Trim();
        Context.HasPassword = HasPassword;
    }

    public bool VerifyPassword(string? providedPassword)
    {
        if (string.IsNullOrEmpty(_password))
            return true;

        return string.Equals(_password, providedPassword?.Trim(), StringComparison.Ordinal);
    }

    public LobbyContext GetContext()
    {
        return Context;
    }

    public bool IsPublic => Context.IsPublic;

    public void SetIsPublic(bool isPublic)
    {
        Context.IsPublic = isPublic;
    }

    public bool IsFull()
    {
        var maxPlayers = Context.GameSettings.GameMode == GameMode.Standard ? 3 : 4;
        return Context.Players.Count >= maxPlayers;
    }

    public PublicLobbySummary ToPublicSummary()
    {
        var maxPlayers = Context.GameSettings.GameMode == GameMode.Standard ? 3 : 4;
        return new PublicLobbySummary
        {
            Code = Context.Code,
            HostNickname = Context.Host.Nickname,
            PlayerCount = Context.Players.Count,
            MaxPlayers = maxPlayers,
            GameMode = Context.GameSettings.GameMode,
            AllowRaise = Context.GameSettings.AllowRaise,
            UnlimitedWin = Context.GameSettings.UnlimitedWin,
            Team1Count = Context.Team1.Count,
            Team2Count = Context.Team2.Count,
            HasPassword = HasPassword
        };
    }

    public AdminLobbySummary ToAdminSummary()
    {
        var maxPlayers = Context.GameSettings.GameMode == GameMode.Standard ? 3 : 4;
        return new AdminLobbySummary
        {
            Code = Context.Code,
            HostNickname = Context.Host.Nickname,
            PlayerCount = Context.Players.Count,
            MaxPlayers = maxPlayers,
            GameMode = Context.GameSettings.GameMode,
            AllowRaise = Context.GameSettings.AllowRaise,
            UnlimitedWin = Context.GameSettings.UnlimitedWin,
            IsPublic = Context.IsPublic,
            Team1Count = Context.Team1.Count,
            Team2Count = Context.Team2.Count,
            HasPassword = HasPassword,
            Players = Context.Players.Select(p => new AdminLobbyPlayerSummary
            {
                Nickname = p.Nickname,
                IsBot = p.IsBot
            }).ToList()
        };
    }

    public void UpdateGameSettings(IGameSettings settings)
    {
        Context.GameSettings.UnlimitedWin = settings.UnlimitedWin;
        Context.GameSettings.AllowRaise = settings.AllowRaise;
        Context.GameSettings.GameMode = settings.GameMode;
        if (Context.GameSettings.GameMode == GameMode.Standard)
        {
            Context.Team1.Clear();
            Context.Team2.Clear();
        }
    }

    public IPlayer? GetPlayer(string ContextConnectionId)
    {
        return Context.Players.FirstOrDefault(x => x.ConnectionId == ContextConnectionId);
    }

    public bool AddPlayer(IPlayer player)
    {
        var maxPlayers = Context.GameSettings.GameMode == GameMode.Standard ? 3 : 4;
        if (BannedPlayers.Contains(player.Id) || Context.Players.Count >= maxPlayers)
            return false;
        Context.Players.Add(player);
        return true;
    }

    public void RemovePlayer(IPlayer player)
    {
        Context.Team1.Remove(player);
        Context.Team2.Remove(player);

        Context.Players.Remove(player);
        if (Context.Host.Id == player.Id && Context.Players.Count > 0)
        {
            Context.Host = Context.Players[0]; // Promote the first player as the new host
        }

    }
    public void KickPlayer(IPlayer player)
    {
        if (BannedPlayers.Contains(player.Id))
            throw new InvalidOperationException("Player is already banned");

        BannedPlayers.Add(player.Id);
        RemovePlayer(player);
    }

    public int AddBots()
    {
        if (Context.GameSettings.GameMode == GameMode.Standard)
        {
            if (Context.Players.Count >= 3)
                return 0;

            var addedBotsStandard = 0;
            var totalBots = Context.Players.Count(player => player.ConnectionId.Contains(AIPlayer.AiPrefix));
            while (Context.Players.Count < 3 && totalBots < 3)
            {
                var bot = new AIPlayer("BOT " + RandomUtils.GenerateRandomName());
                Context.Players.Add(bot);
                addedBotsStandard++;
                totalBots++;
            }
            return addedBotsStandard;
        }

        if (Context.Players.Count == 4)
            return 0; // No bots needed, max players reached
        if (Context.Team1.Count == 2 && Context.Team2.Count == 2)
            return 0; // No bots needed, both teams are full

        var addedBots = 0;
        var totalBotsSiadany = Context.Players.Count(player => player.ConnectionId.Contains(AIPlayer.AiPrefix));
        while (Context.Players.Count != 4 && Context.Team1.Count != 2 && totalBotsSiadany < 3)
        {
            var bot = new AIPlayer("BOT " + RandomUtils.GenerateRandomName());
            Context.Players.Add(bot);
            Context.Team1.Add(bot);
            addedBots++;
            totalBotsSiadany++;
        }
        while (Context.Players.Count != 4 && Context.Team2.Count != 2 && totalBotsSiadany < 3)
        {
            var bot = new AIPlayer("BOT " + RandomUtils.GenerateRandomName());
            Context.Players.Add(bot);
            Context.Team2.Add(bot);
            addedBots++;
            totalBotsSiadany++;
        }
        return addedBots;
    }
    public bool IsRoomEmpty()
    {
        var humanPlayers = Context.Players.Count(player => !player.ConnectionId.Contains(AIPlayer.AiPrefix));
        return humanPlayers == 0;
    }

    public bool isPlayerBanned(string connectionId)
    {
        return BannedPlayers.Contains(connectionId);
    }

    public bool isHost(string connectionId)
    {
        if (Context.Host == null)
            return false;

        return Context.Host.ConnectionId == connectionId;
    }

    public bool IsLobbyReady()
    {
        if (Context.GameSettings.GameMode == GameMode.Standard)
        {
            return Context.Players.Count is >= 2 and <= 3;
        }

        return Context.Players.Count == 4 && Context.Team1.Count == 2 && Context.Team2.Count == 2;
    }

    public void LeaveTeam(IPlayer player)
    {
        if (Context.GameSettings.GameMode == GameMode.Standard)
            return;
        Context.Team1.Remove(player);
        Context.Team2.Remove(player);
    }

    public bool JoinTeam1(IPlayer player)
    {
        if (Context.GameSettings.GameMode == GameMode.Standard)
            return false;
        if (Context.Team1.Count < 2 && !Context.Team1.Contains(player))
        {
            Context.Team2.Remove(player);
            Context.Team1.Add(player);
            return true;
        }
        return false;
    }

    public bool JoinTeam2(IPlayer player)
    {
        if (Context.GameSettings.GameMode == GameMode.Standard)
            return false;
        if (Context.Team2.Count < 2 && !Context.Team2.Contains(player))
        {
            Context.Team1.Remove(player);
            Context.Team2.Add(player);
            return true;
        }
        return false;
    }

    public void Shuffle()
    {
        if (Context.Players.Count < 2)
            return;

        if (Context.GameSettings.GameMode == GameMode.Siadany)
        {
            var shuffled = Context.Players.OrderBy(_ => Random.Shared.Next()).ToList();
            Context.Players.Clear();
            Context.Players.AddRange(shuffled);
            Context.Team1.Clear();
            Context.Team2.Clear();
            for (var i = 0; i < shuffled.Count; i++)
            {
                if (i % 2 == 0)
                {
                    if (Context.Team1.Count < 2)
                        Context.Team1.Add(shuffled[i]);
                    else
                        Context.Team2.Add(shuffled[i]);
                }
                else
                {
                    if (Context.Team2.Count < 2)
                        Context.Team2.Add(shuffled[i]);
                    else
                        Context.Team1.Add(shuffled[i]);
                }
            }
        }
        else
        {
            var shuffled = Context.Players.OrderBy(_ => Random.Shared.Next()).ToList();
            Context.Players.Clear();
            Context.Players.AddRange(shuffled);
        }
    }
}

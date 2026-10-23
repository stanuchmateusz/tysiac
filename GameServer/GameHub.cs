using System.Text;
using System.Text.RegularExpressions;
using GameServer.Models;
using GameServer.Models.Context;
using GameServer.Models.Enums;
using GameServer.Models.impl;
using GameServer.Services;
using GameServer.Services.Auth;
using GameServer.Services.Bot;
using Serilog;

namespace GameServer;

using Microsoft.AspNetCore.SignalR;

public class GameHub(GameManager gameManager, LobbyManager lobbyManager, AdminAuthService adminAuthService, DiscordLobbyBridge discordLobbyBridge, NeuralBotPolicy botPolicy, ReplayLogReader replayLogReader, AccountService accountService)
    : Hub
{
    private const string LeaveGameMethodName = "LeaveGame";
    private const string GameCreatedMethodName = "GameCreated";
    private const string UpdateMethodName = "UpdateContext";
    private const string RoundSummaryMethodName = "RoundSummary";
    private const string AdminSpectatorUpdateMethodName = "AdminSpectatorUpdate";
    private const string PublicSpectatorUpdateMethodName = "PublicSpectatorUpdate";
    private const string RematchReadyMethodName = "RematchReady";
    private const string RematchVoteUpdateMethodName = "RematchVoteUpdate";

    private const string KickedMethodName = "Kicked";
    private const string LobbyJoinedMethodName = "RoomJoined";
    private const string LobbyUpdateMethodName = "LobbyUpdate";
    private const string LobbyCreatedMethodName = "RoomCreated";

    private const string PlayerNotFoundExceptionMessage = "Player not found in room ";
    private const string GameNotFoundExceptionMessage = "Game not found";

    private const int BotTurnDelay = 1200;
    private const int AfterTakeDelay = 2000;

    private string? GetGuestQueryId()
    {
        var httpContext = Context.GetHttpContext();
        if (httpContext == null)
            return null;
        var userIdFromQuery = httpContext.Request.Query["userId"];
        return userIdFromQuery.Count > 0 ? userIdFromQuery[0] : null;
    }

    private Guid? GetAccountId() => AuthSession.CurrentUserId(Context.User ?? new System.Security.Claims.ClaimsPrincipal());

    private string? GetPlayerId()
    {
        var accountId = GetAccountId();
        return accountId?.ToString() ?? GetGuestQueryId();
    }

    private string? GetDiscordUserId()
    {
        var fromClaim = Context.User?.FindFirst(AuthSession.DiscordIdClaim)?.Value;
        if (!string.IsNullOrWhiteSpace(fromClaim))
            return fromClaim;
        return GetGuestQueryId();
    }

    private async Task<HumanPlayer> CreateHuman(string nickname, string? avatar)
    {
        var cleanAvatar = SanitizeAvatar(avatar);
        var accountId = GetAccountId();
        if (accountId != null)
        {
            var account = await accountService.FindAsync(accountId.Value);
            if (account != null)
            {
                await accountService.UpdateDisplayNameAsync(account, nickname);
                var effectiveAvatar = cleanAvatar ?? SanitizeAvatar(account.Avatar);
                return new HumanPlayer(Context.ConnectionId, nickname, account.Id.ToString(), effectiveAvatar);
            }
        }

        return new HumanPlayer(Context.ConnectionId, nickname, GetGuestQueryId(), cleanAvatar);
    }

    public override async Task OnConnectedAsync()
    {
        var httpContext = Context.GetHttpContext();
        if (httpContext == null)
        {
            Log.Error("HttpContext is null on connection");
            throw new HubException("HttpContext is null");
        }

        var connectionId = Context.ConnectionId;
        var userId = GetPlayerId();

        Log.Debug("Connected {ConnId}", connectionId);

        if (!string.IsNullOrEmpty(userId))
        {
            Log.Debug("Connection: {ConnID} - trying to restore connection - userId: {UserId} ", connectionId, userId);
            var code = gameManager.TryToRestoreConnection(connectionId, userId);
            if (code != null)
            {
                await Groups.AddToGroupAsync(connectionId, code);
                await Clients.Client(connectionId).SendAsync("ReconnectState", code);
                var gameService = gameManager.GetRoom(code);
                if (gameService != null)
                {
                    try
                    {
                        await NotifyUpdatedGameState(gameService);
                    }
                    catch (Exception ex)
                    {
                        Log.Error(ex, "Failed to push state after reconnect in {RoomCode}", code);
                    }
                }
            }
        }

        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        Log.Debug("Disconnected {ConnId}", Context.ConnectionId);

        var lobbiesWithUser = lobbyManager.GetLobbiesWithUser(Context.ConnectionId);
        foreach (var lobbyService in lobbiesWithUser)
        {
            var lobbyCtx = lobbyService.GetContext();
            var code = lobbyCtx.Code;
            if (lobbyManager.LeaveRoom(lobbyService, Context.ConnectionId))
            {
                Log.Information("Left room {RoomCode} and lobby got disposed", code);
            }
            else
            {
                Log.Information("Left room {RoomCode}", code);
                await Groups.RemoveFromGroupAsync(Context.ConnectionId, code);
                await Clients.Groups(code).SendAsync(LobbyUpdateMethodName,
                    lobbyManager.GetRoom(code));
            }
        }

        var games = gameManager.Disconnect(Context.ConnectionId);
        foreach (var game in games)
        {
            try
            {
                if (game.CurrentPhase == GamePhase.GameOver)
                {
                    var player = game.Players.FirstOrDefault(p => p.ConnectionId == Context.ConnectionId);
                    if (player != null)
                    {
                        var (state, canTrigger) = game.CheckRematchAfterPlayerLeft(player);
                        if (canTrigger)
                        {
                            await TriggerRematch(game, game.RoomCode);
                            continue;
                        }
                        await Clients.Group(game.RoomCode).SendAsync(RematchVoteUpdateMethodName, state);
                    }
                }
                await NotifyUpdatedGameState(game);
            }
            catch (Exception ex)
            {
                Log.Error(ex, "Failed to push state after disconnect in {RoomCode}", game.RoomCode);
            }
        }

        gameManager.RemoveSpectatorFromAll(Context.ConnectionId);

        await base.OnDisconnectedAsync(exception);
    }

    #region Lobby

    public async Task GetLobbyContext(string roomCode)
    {
        // Check if the room exists and the player is in it
        lobbyManager.GetPlayerFromRoom(roomCode, Context.ConnectionId);
        var roomCtx = lobbyManager.GetRoom(roomCode).GetContext();

        await Clients.Caller.SendAsync(LobbyUpdateMethodName, roomCtx);
    }

    public async Task JoinRoom(string roomCode, string nickname, string? avatar, string? password = null)
    {
        if (!ValidateNickname(nickname))
            throw new HubException("Invalid nickname");

        var player = await CreateHuman(nickname, avatar);
        lobbyManager.JoinRoom(roomCode, player, password);

        await Groups.AddToGroupAsync(Context.ConnectionId, roomCode);
        await Clients.Caller.SendAsync(LobbyJoinedMethodName, roomCode);
        await Clients.Groups(roomCode).SendAsync(LobbyUpdateMethodName,
            lobbyManager.GetRoom(roomCode).GetContext());

        Log.Debug("Joined {Nickname} room {RoomCode}", nickname, roomCode);
    }

    public async Task JoinTeam(string roomCode, bool isTeam1)
    {
        var lobby = lobbyManager.GetRoom(roomCode);

        var player = lobby.GetPlayer(Context.ConnectionId);
        if (player == null)
            throw new HubException(PlayerNotFoundExceptionMessage + roomCode);
        if (isTeam1)
        {
            Log.Debug("Joining {Nickname} team1", player.Nickname);
            LobbyManager.AddToTeam1(lobby, player);
        }
        else
        {
            Log.Debug("Joining {Nickname} team2", player.Nickname);
            LobbyManager.AddToTeam2(lobby, player);
        }

        await Clients.Groups(roomCode).SendAsync(LobbyUpdateMethodName, lobbyManager.GetRoom(roomCode).GetContext());
    }

    public async Task CreateRoom(string nickname, bool isPublic, string? avatar, string? password = null)
    {
        if (!ValidateNickname(nickname))
            throw new HubException("Invalid nickname");

        if (password != null && password.Length > 32)
            throw new HubException("Password too long");

        var player = await CreateHuman(nickname, avatar);
        var roomCode = lobbyManager.CreateRoom(player, isPublic, password: password);

        await Groups.AddToGroupAsync(Context.ConnectionId, roomCode);
        await Clients.Caller.SendAsync(LobbyCreatedMethodName, roomCode);
        Log.Information("Created room {RoomCode} (public: {IsPublic}, hasPassword: {HasPassword})", roomCode, isPublic, !string.IsNullOrWhiteSpace(password));
    }

    public async Task JoinDiscordChannelLobby(string channelId, string nickname, string? avatar)
    {
        if (!ValidateNickname(nickname))
            throw new HubException("Invalid nickname");

        var discordUserId = GetDiscordUserId();
        if (string.IsNullOrWhiteSpace(discordUserId))
            throw new HubException("Discord user id required");

        if (!discordLobbyBridge.CanJoin(channelId, discordUserId))
            throw new HubException("Not authorized to join this Discord lobby");

        var session = discordLobbyBridge.GetChannelLobby(channelId);
        if (session == null)
            throw new HubException("No Discord lobby for this channel");

        var roomCode = session.RoomCode;
        var isHost = session.HostDiscordUserId == discordUserId;
        var player = await CreateHuman(nickname, avatar);

        LobbyService? existingLobby = null;
        try
        {
            existingLobby = lobbyManager.GetRoom(roomCode);
        }
        catch (HubException)
        {
            // lobby not created yet in game server
        }

        if (existingLobby == null)
        {
            if (!isHost)
                throw new HubException("Host must join first to create the lobby");

            lobbyManager.CreateRoom(player, isPublic: false, preferredRoomCode: roomCode);
            await Groups.AddToGroupAsync(Context.ConnectionId, roomCode);
            await Clients.Caller.SendAsync(LobbyCreatedMethodName, roomCode);
            Log.Information("Discord channel {ChannelId} created room {RoomCode}", channelId, roomCode);
            return;
        }

        lobbyManager.JoinRoom(roomCode, player);
        await Groups.AddToGroupAsync(Context.ConnectionId, roomCode);
        await Clients.Caller.SendAsync(LobbyJoinedMethodName, roomCode);
        await Clients.Groups(roomCode).SendAsync(LobbyUpdateMethodName, lobbyManager.GetRoom(roomCode).GetContext());
        Log.Information("Discord user {DiscordUserId} joined room {RoomCode} via channel {ChannelId}", discordUserId, roomCode, channelId);
    }

    public Task<IReadOnlyList<PublicLobbySummary>> GetPublicLobbies()
    {
        return Task.FromResult(lobbyManager.GetPublicLobbies());
    }

    public async Task SetLobbyPublic(string roomCode, bool isPublic)
    {
        var lobbyService = lobbyManager.GetRoom(roomCode);
        if (!lobbyService.isHost(Context.ConnectionId))
            throw new HubException("Only host can change lobby visibility");

        lobbyManager.SetLobbyPublic(roomCode, isPublic);
        await Clients.Groups(roomCode).SendAsync(LobbyUpdateMethodName, lobbyService.GetContext());
        Log.Information("Room {RoomCode} public visibility set to {IsPublic}", roomCode, isPublic);
    }

    public async Task SetLobbyPassword(string roomCode, string? password)
    {
        var lobbyService = lobbyManager.GetRoom(roomCode);
        if (!lobbyService.isHost(Context.ConnectionId))
            throw new HubException("Only host can change room password");

        lobbyManager.SetLobbyPassword(roomCode, password);
        await Clients.Groups(roomCode).SendAsync(LobbyUpdateMethodName, lobbyService.GetContext());
        Log.Information("Room {RoomCode} password updated (hasPassword: {HasPassword})", roomCode, lobbyService.HasPassword);
    }

    public Task<string?> GetLobbyPassword(string roomCode)
    {
        var lobbyService = lobbyManager.GetRoom(roomCode);
        if (!lobbyService.isHost(Context.ConnectionId))
            throw new HubException("Only host can view room password");

        return Task.FromResult(lobbyService.Password);
    }

    public async Task LeaveTeam(string roomCode)
    {
        var player = lobbyManager.GetPlayerFromRoom(roomCode, Context.ConnectionId);

        lobbyManager.LeaveTeam(roomCode, player);
        await Clients.Groups(roomCode).SendAsync(LobbyUpdateMethodName, lobbyManager.GetRoom(roomCode).GetContext());
        Log.Debug("{Player} left team in {RoomCode}", player, roomCode);
    }

    public async Task AddBots(string roomCode)
    {
        var lobbyService = lobbyManager.GetRoom(roomCode);

        var isHost = lobbyService.isHost(Context.ConnectionId);
        if (!isHost)
            throw new HubException("Only host can add bots!");

        var addedBotsCount = lobbyService.AddBots();
        if (addedBotsCount == 0)
        {
            Log.Information("No bots added to {RoomCode}, both teams are full", roomCode);
            return;
        }
        await Clients.Groups(roomCode).SendAsync(LobbyUpdateMethodName, lobbyManager.GetRoom(roomCode).GetContext());
        Log.Information("Added {Bots} to {RoomCode}", addedBotsCount, roomCode);
    }

    public async Task KickPlayer(string roomCode, string connectionId)
    {
        var lobbyService = lobbyManager.GetRoom(roomCode);

        var isHost = lobbyService.isHost(Context.ConnectionId);
        if (!isHost)
            throw new HubException("Only host can kick players");

        var player = lobbyService.GetPlayer(connectionId);

        if (player == null)
            throw new HubException(PlayerNotFoundExceptionMessage + roomCode);

        lobbyManager.KickPlayer(roomCode, player.ConnectionId);

        await Clients.Client(player.ConnectionId).SendAsync(KickedMethodName);
        await Groups.RemoveFromGroupAsync(connectionId, roomCode);

        await Clients.Groups(roomCode).SendAsync(LobbyUpdateMethodName, lobbyManager.GetRoom(roomCode).GetContext());
        Log.Information("Kicked {Player} from {RoomCode}", player, roomCode);
    }

    public async Task LeaveRoom(string roomCode)
    {
        try
        {
            if (lobbyManager.LeaveRoom(roomCode, Context.ConnectionId))
            {
                Log.Information("Left room {RoomCode} and lobby got disposed", roomCode);
                return;
            }
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, roomCode);
            await Clients.Groups(roomCode).SendAsync(LobbyUpdateMethodName, lobbyManager.GetRoom(roomCode).GetContext());
            Log.Information("Left room {RoomCode}", roomCode);
        }
        catch (HubException)
        {
            //ignore
        }
    }

    public async Task UpdateRoomSettings(string roomCode, GameSettings settings)
    {
        var lobbyService = lobbyManager.GetRoom(roomCode);
        if (!lobbyService.isHost(Context.ConnectionId))
            throw new HubException("Only host can update game settings");

        Log.Information("Updating game settings in room {RoomCode}", roomCode);
        lobbyService.UpdateGameSettings(settings);

        await Clients.Groups(roomCode).SendAsync(LobbyUpdateMethodName, lobbyService.GetContext());
    }

    public async Task ShuffleTeams(string roomCode)
    {
        var lobbyService = lobbyManager.GetRoom(roomCode);
        if (!lobbyService.isHost(Context.ConnectionId))
            throw new HubException("Only host can shuffle teams");

        lobbyService.Shuffle();
        await Clients.Groups(roomCode).SendAsync(LobbyUpdateMethodName, lobbyService.GetContext());
    }

    public Task ShuffleLobby(string roomCode) => ShuffleTeams(roomCode);

    public async Task StartRoom(string roomCode)
    {
        var lobbyService = lobbyManager.GetRoom(roomCode);

        if (!lobbyService.isHost(Context.ConnectionId))
            throw new HubException("Only host can start the game");

        if (!lobbyService.IsLobbyReady())
            throw new HubException("Not enough players to start the game");

        gameManager.CreateNewGame(lobbyService.GetContext());
        var gameService = gameManager.GetRoom(roomCode);
        if (gameService == null)
            throw new HubException(GameNotFoundExceptionMessage);

        Log.Information("Starting room {RoomCode}", roomCode);

        //cleanup lobby
        lobbyManager.RemoveRoom(roomCode);
        discordLobbyBridge.CloseByRoomCode(roomCode);

        await StartGame(roomCode);
        await Clients.Groups(roomCode).SendAsync(GameCreatedMethodName);
    }

    #endregion

    #region Admin

    public Task<bool> AdminValidateToken(string token)
    {
        return Task.FromResult(adminAuthService.IsTokenValid(token));
    }

    public Task<IReadOnlyList<AdminLobbySummary>> AdminGetAllLobbies(string token)
    {
        adminAuthService.ValidateToken(token);
        return Task.FromResult(lobbyManager.GetAllLobbies());
    }

    public Task<IReadOnlyList<AdminGameSummary>> AdminGetAllGames(string token)
    {
        adminAuthService.ValidateToken(token);
        return Task.FromResult(gameManager.GetAllActiveGames());
    }

    public Task<LobbyContext> AdminGetLobbyDetail(string token, string roomCode)
    {
        adminAuthService.ValidateToken(token);
        return Task.FromResult(lobbyManager.GetRoom(roomCode).GetContext());
    }

    public async Task AdminSpectateGame(string token, string roomCode)
    {
        adminAuthService.ValidateToken(token);
        var gameService = gameManager.GetRoom(roomCode);
        if (gameService == null)
            throw new HubException(GameNotFoundExceptionMessage);

        gameService.AddAdminSpectator(Context.ConnectionId);
        await Clients.Caller.SendAsync(AdminSpectatorUpdateMethodName, gameService.GetAdminSpectatorState());
    }

    public Task AdminStopSpectating(string token, string roomCode)
    {
        adminAuthService.ValidateToken(token);
        var gameService = gameManager.GetRoom(roomCode);
        gameService?.RemoveAdminSpectator(Context.ConnectionId);
        return Task.CompletedTask;
    }

    public Task<AdminGameLogList> AdminListGameLogs(string token)
    {
        adminAuthService.ValidateToken(token);
        return Task.FromResult(replayLogReader.ListGames());
    }

    public Task<AdminGameReplay> AdminGetGameReplay(string token, string gameId)
    {
        adminAuthService.ValidateToken(token);
        var replay = replayLogReader.GetReplay(gameId);
        if (replay == null)
            throw new HubException("Replay not found");
        return Task.FromResult(replay);
    }

    public Task<AdminGameReplay> GetFinishedReplay(string gameId)
    {
        var replay = replayLogReader.GetReplay(gameId);
        if (replay == null)
            throw new HubException("Brak zapisu tej partii");
        if (replay.Frames.Count == 0 || replay.Frames[^1].EventType != "game_end")
            throw new HubException("Ta partia nie została dokończona");
        return Task.FromResult(replay);
    }

    public async Task WatchGame(string roomCode)
    {
        var gameService = gameManager.GetRoom(roomCode);
        if (gameService == null)
            throw new HubException(GameNotFoundExceptionMessage);
        if (!gameService.IsPublic)
            throw new HubException("Ten stół nie jest publiczny");

        gameService.AddPublicSpectator(Context.ConnectionId);
        await Clients.Caller.SendAsync(PublicSpectatorUpdateMethodName, gameService.GetWatchState());
    }

    public Task StopWatching(string roomCode)
    {
        gameManager.GetRoom(roomCode)?.RemovePublicSpectator(Context.ConnectionId);
        return Task.CompletedTask;
    }

    public async Task Rematch(string roomCode)
    {
        await VoteRematch(roomCode, true);
    }

    public async Task VoteRematch(string roomCode, bool accept = true)
    {
        var table = gameManager.GetRoom(roomCode);
        if (table == null)
            throw new HubException(GameNotFoundExceptionMessage);
        if (table.CurrentPhase != GamePhase.GameOver)
            throw new HubException("Gra jeszcze trwa");

        var caller = RequireActor(table);
        var (state, canTrigger) = table.VoteRematch(caller, accept);

        if (canTrigger)
        {
            await TriggerRematch(table, roomCode);
        }
        else
        {
            await Clients.Group(roomCode).SendAsync(RematchVoteUpdateMethodName, state);
        }
    }

    public async Task CancelRematchVote(string roomCode)
    {
        var table = gameManager.GetRoom(roomCode);
        if (table == null)
            throw new HubException(GameNotFoundExceptionMessage);
        if (table.CurrentPhase != GamePhase.GameOver)
            throw new HubException("Gra jeszcze trwa");

        var caller = RequireActor(table);
        var state = table.CancelRematchVote(caller);
        await Clients.Group(roomCode).SendAsync(RematchVoteUpdateMethodName, state);
    }

    public Task<RematchVoteState> GetRematchVote(string roomCode)
    {
        var table = gameManager.GetRoom(roomCode);
        if (table == null)
            throw new HubException(GameNotFoundExceptionMessage);

        return Task.FromResult(table.GetRematchVoteState());
    }

    private async Task TriggerRematch(GameService table, string roomCode)
    {
        var humans = table.GetActiveHumanPlayers();
        if (humans.Count == 0)
            return;

        var newCode = table.GetOrCreateRematch(() => CreateRematchLobby(table, humans));
        foreach (var human in humans)
        {
            await Groups.AddToGroupAsync(human.ConnectionId, newCode);
            await Clients.Client(human.ConnectionId).SendAsync(RematchReadyMethodName, newCode);
        }

        gameManager.RemoveRoom(roomCode);
    }

    private string CreateRematchLobby(GameService table, List<IPlayer> humans)
    {
        var ordered = table.SeatedPlayers;
        var hostSrc = humans.FirstOrDefault(player => player.ConnectionId == Context.ConnectionId) ?? humans[0];
        var host = CopyHuman(hostSrc);
        var code = lobbyManager.CreateRoom(host, table.IsPublic);
        var lobby = lobbyManager.GetRoom(code);
        lobby.UpdateGameSettings(new GameSettings
        {
            UnlimitedWin = table.Settings.UnlimitedWin,
            AllowRaise = table.Settings.AllowRaise,
            GameMode = table.Settings.GameMode
        });

        var copies = new List<(IPlayer Source, IPlayer Copy)> { (hostSrc, host) };
        foreach (var source in ordered)
        {
            if (ReferenceEquals(source, hostSrc))
                continue;
            if (source.IsBot)
            {
                var bot = new AIPlayer(source.Nickname);
                lobbyManager.JoinRoom(code, bot);
                copies.Add((source, bot));
                continue;
            }
            if (!humans.Contains(source))
                continue;
            var human = CopyHuman(source);
            lobbyManager.JoinRoom(code, human);
            copies.Add((source, human));
        }

        if (table.Settings.GameMode == GameMode.Siadany)
        {
            foreach (var (source, copy) in copies)
            {
                if (source.Team == Team.Team1)
                    LobbyManager.AddToTeam1(lobby, copy);
                else if (source.Team == Team.Team2)
                    LobbyManager.AddToTeam2(lobby, copy);
            }
        }

        return code;
    }

    private static HumanPlayer CopyHuman(IPlayer source) =>
        new(source.ConnectionId, source.Nickname, source.Id, source.Avatar);

    #endregion

    #region Game Actions

    public async Task GetGameContext(string roomCode)
    {
        var gameService = gameManager.GetRoom(roomCode);
        if (gameService == null)
            throw new HubException(GameNotFoundExceptionMessage);
        var player = RequireActor(gameService);
        var gameContext = gameService.GetGameState();

        await Clients.Client(player.ConnectionId).SendAsync(UpdateMethodName, new UpdateContext
        {
            GameCtx = gameContext,
            UserCtx = gameService.GetUserState(player)
        });

        if (gameService.CurrentPhase == GamePhase.GameOver)
        {
            await Clients.Client(player.ConnectionId).SendAsync(RematchVoteUpdateMethodName, gameService.GetRematchVoteState());
        }
    }

    /// <summary>
    /// Starts the game in the specified room.
    /// Sends a notification to all clients in the room.
    /// <param name="roomCode">code of the room</param>
    /// If the room does not exist, throws a HubException.
    /// </summary>
    public async Task StartGame(string roomCode)
    {
        Log.Information("Starting game in room");
        var table = gameManager.GetRoom(roomCode);
        if (table == null)
            throw new HubException(GameNotFoundExceptionMessage);
        table.StartGame();
        await Clients.Group(roomCode).SendAsync("GameStarted");
        await NotifyUpdatedGameState(roomCode);
    }

    public async Task LeaveGame(string roomCode)
    {
        var table = gameManager.GetRoom(roomCode);
        if (table == null)
        {
            return;
        }

        var player = RequireActor(table);
        Log.Information("Permanently leaving game {RoomCode} for player {Player}", roomCode, player.Nickname);

        table.PauseGame(player);
        table.AbandoneGame(player);

        if (table.AllPlayersLeft())
        {
            gameManager.RemoveRoom(roomCode);
            Log.Information("Game {RoomCode} has been removed", roomCode);
            return;
        }

        if (table.CurrentPhase == GamePhase.GameOver)
        {
            var (state, canTrigger) = table.CheckRematchAfterPlayerLeft(player);
            if (canTrigger)
            {
                await TriggerRematch(table, roomCode);
                return;
            }
            await Clients.Group(roomCode).SendAsync(RematchVoteUpdateMethodName, state);
        }

        await Clients.Group(roomCode).SendAsync(LeaveGameMethodName, player.Nickname);
        try
        {
            await NotifyUpdatedGameState(roomCode);
        }
        catch (Exception e)
        {
            Log.Warning("[{Code}] {Message}", roomCode, e.Message);
        }
    }

    public async Task PlaceBid(string roomCode, int bid)
    {
        var table = RequireTable(roomCode);
        var player = RequireActor(table);
        InvokeGame(() => table.PlaceBid(player, bid));
        await NotifyUpdatedGameState(table);
    }

    public async Task GiveCard(string roomCode, string card, string toPlayerId)
    {
        var table = RequireTable(roomCode);
        var player = RequireActor(table);
        var targetPlayer = table.GetPlayerFromRoom(toPlayerId);
        if (targetPlayer == null)
            throw new HubException("Target player not found in room");
        Log.Debug("[{RoomCode}] Giving card {Card} to {PlayerId}", roomCode, card, targetPlayer.Nickname);
        InvokeGame(() => table.DistributeCard(player, card, targetPlayer));

        await NotifyUpdatedGameState(table);
    }

    public async Task PassBid(string roomCode)
    {
        var table = RequireTable(roomCode);
        var player = RequireActor(table);
        InvokeGame(() => table.PassBid(player));
        await NotifyUpdatedGameState(table);
    }

    public async Task PlayCard(string roomCode, string cardShortName)
    {
        var table = RequireTable(roomCode);
        var player = RequireActor(table);

        var card = player.Hand.FirstOrDefault(card => card.ShortName == cardShortName);
        if (card == null)
            throw new HubException("Card not found in player's hand");
        InvokeGame(() => table.PlayCard(player, card));

        await NotifyUpdatedGameState(table);
        if (table.CurrentPhase == GamePhase.ShowTable)
            await FinishTake(table);
    }

    private async Task NotifyRoundSummary(GameService gameService, Dictionary<Team, RoundSummary> roundSummary)
    {
        foreach (var player in gameService.Players.Where(p => !p.IsBot))
        {
            Log.Debug("Player {Nickname} receives summary", player.Nickname);
            if (player.Team != null && roundSummary.TryGetValue(player.Team.Value, out var summary))
            {
                await Clients.Client(player.ConnectionId).SendAsync(RoundSummaryMethodName, summary);
            }
            else
            {
                Log.Warning("Player {Nickname} does not have a team summary", player.Nickname);
            }
        }
    }
    private static bool ValidateNickname(string nickname)
    {
        if (nickname.Length is < 3 or > 25)
            return false;

        return Regex.IsMatch(nickname, @"^[a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ _]+$");
    }

    private static string? SanitizeAvatar(string? avatar)
    {
        if (string.IsNullOrWhiteSpace(avatar))
            return null;

        var trimmed = avatar.Trim();
        if (Regex.IsMatch(trimmed, "^[a-z0-9-]{1,32}$"))
            return trimmed;

        if (trimmed.Length <= 256 && Uri.TryCreate(trimmed, UriKind.Absolute, out var uri) &&
            (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
            return trimmed;

        return null;
    }

    private GameService RequireTable(string roomCode) =>
        gameManager.GetRoom(roomCode) ?? throw new HubException(GameNotFoundExceptionMessage);

    private IPlayer RequireActor(GameService table)
    {
        var player = table.FindActor(Context.ConnectionId, GetPlayerId());
        if (player == null)
            throw new HubException(PlayerNotFoundExceptionMessage + table.RoomCode);
        return player;
    }

    private static bool CanReceiveState(IPlayer player) =>
        !player.IsBot && !string.IsNullOrEmpty(player.ConnectionId) && player.ConnectionId != "NULL";

    private static void InvokeGame(Action action)
    {
        try
        {
            action();
        }
        catch (Exception ex) when (ex is InvalidOperationException or ArgumentException)
        {
            throw new HubException(ex.Message);
        }
    }

    private async Task FinishTake(GameService table)
    {
        await PushState(table);
        await Task.Delay(AfterTakeDelay);
        if (table.CurrentPhase != GamePhase.ShowTable)
            return;
        table.CurrentPhase = GamePhase.Playing;
        var summary = table.CompleteTake();
        await NotifyUpdatedGameState(table);
        if (summary != null)
            await NotifyRoundSummary(table, summary);
    }

    private async Task NotifyUpdatedGameState(string roomCode)
    {
        var roomService = gameManager.GetRoom(roomCode);
        if (roomService == null)
            throw new HubException(GameNotFoundExceptionMessage);
        await NotifyUpdatedGameState(roomService);
    }

    private async Task NotifyAdminSpectators(GameService gameService)
    {
        if (!gameService.HasAdminSpectators)
            return;

        var adminCtx = gameService.GetAdminSpectatorState();
        foreach (var connId in gameService.AdminSpectators)
        {
            await Clients.Client(connId).SendAsync(AdminSpectatorUpdateMethodName, adminCtx);
        }
    }

    private async Task NotifyPublicSpectators(GameService gameService)
    {
        if (!gameService.HasPublicSpectators)
            return;

        var watchCtx = gameService.GetWatchState();
        foreach (var connId in gameService.PublicSpectators)
        {
            await Clients.Client(connId).SendAsync(PublicSpectatorUpdateMethodName, watchCtx);
        }
    }

    private async Task PushState(GameService gameService)
    {
        var gameContext = gameService.GetGameState();
        foreach (var player in gameService.Players.Where(CanReceiveState))
        {
            await Clients.Client(player.ConnectionId).SendAsync(UpdateMethodName, new UpdateContext
            {
                GameCtx = gameContext,
                UserCtx = gameService.GetUserState(player)
            });
        }

        await NotifyAdminSpectators(gameService);
        await NotifyPublicSpectators(gameService);
        gameManager.Save(gameService);
    }

    private async Task NotifyUpdatedGameState(GameService gameService)
    {
        await PushState(gameService);

        while (gameService.CurrentPhase is GamePhase.IncreaseBet or GamePhase.Playing or GamePhase.CardDistribution or GamePhase.Auction)
        {
            var currentPlayer = gameService.GetGameState().CurrentPlayer;

            if (currentPlayer is AIPlayer bot)
            {
                Log.Debug("[{RoomCode}] Processing turn for bot: {BotNickname} in phase {GamePhase}",
                    gameService.RoomCode, bot.Nickname, gameService.CurrentPhase);

                await Task.Delay(BotTurnDelay);

                try
                {
                    AiService.ProcessTurn(gameService, bot, botPolicy);
                    if (gameService.CurrentPhase == GamePhase.ShowTable)
                    {
                        await FinishTake(gameService);
                        if (gameService.CurrentPhase == GamePhase.GameOver)
                            break;
                        continue;
                    }

                    await PushState(gameService);
                }
                catch (Exception ex)
                {
                    Log.Error(ex, "[{RoomCode}] Bot {Bot} failed in {Phase}", gameService.RoomCode, bot.Nickname, gameService.CurrentPhase);
                    break;
                }

                if (gameService.CurrentPhase == GamePhase.GameOver)
                {
                    Log.Debug("[{RoomCode}] Game ended after bot's turn.", gameService.RoomCode);
                    break;
                }
            }
            else
            {
                Log.Debug(
                    "[{RoomCode}] Current player {PlayerNickname} is human or null, stopping bot processing loop.",
                    gameService.RoomCode, currentPlayer?.Nickname);
                break;
            }
        }
    }

    #endregion
}

public class UpdateContext
{
    public required GameContext GameCtx { get; set; }
    public required UserContext UserCtx { get; set; }
}
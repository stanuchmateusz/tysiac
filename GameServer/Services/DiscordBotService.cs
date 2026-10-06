using Discord;
using Discord.WebSocket;
using GameServer.Models.Context;
using Microsoft.AspNetCore.SignalR;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Hosting;
using Serilog;

namespace GameServer.Services;

public class DiscordBotService : IHostedService
{
    private readonly IConfiguration _configuration;
    private readonly DiscordLobbyBridge _lobbyBridge;
    private readonly LobbyManager _lobbyManager;
    private DiscordSocketClient? _client;

    public DiscordBotService(
        IConfiguration configuration,
        DiscordLobbyBridge lobbyBridge,
        LobbyManager lobbyManager)
    {
        _configuration = configuration;
        _lobbyBridge = lobbyBridge;
        _lobbyManager = lobbyManager;
    }

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        var token = _configuration["DISCORD_BOT_TOKEN"] ?? _configuration["Discord:BotToken"];
        if (string.IsNullOrWhiteSpace(token))
        {
            Log.Information("DISCORD_BOT_TOKEN not set — Discord bot disabled");
            return;
        }

        var config = new DiscordSocketConfig
        {
            GatewayIntents = GatewayIntents.Guilds
        };

        _client = new DiscordSocketClient(config);
        _client.Log += message =>
        {
            var level = message.Severity switch
            {
                LogSeverity.Critical => Serilog.Events.LogEventLevel.Fatal,
                LogSeverity.Error => Serilog.Events.LogEventLevel.Error,
                LogSeverity.Warning => Serilog.Events.LogEventLevel.Warning,
                LogSeverity.Info => Serilog.Events.LogEventLevel.Information,
                LogSeverity.Verbose => Serilog.Events.LogEventLevel.Verbose,
                LogSeverity.Debug => Serilog.Events.LogEventLevel.Debug,
                _ => Serilog.Events.LogEventLevel.Information
            };
            Log.Write(level, "[Discord] {Message}", message.Message);
            return Task.CompletedTask;
        };

        _client.Ready += RegisterCommandsAsync;
        _client.InteractionCreated += HandleInteractionAsync;

        await _client.LoginAsync(TokenType.Bot, token);
        await _client.StartAsync();
        Log.Information("Discord bot started");
    }

    public async Task StopAsync(CancellationToken cancellationToken)
    {
        if (_client == null)
            return;

        await _client.StopAsync();
        await _client.LogoutAsync();
        _client.Dispose();
        _client = null;
    }

    private async Task RegisterCommandsAsync()
    {
        if (_client == null)
            return;

        var lobbyCommand = new SlashCommandBuilder()
            .WithName("lobby")
            .WithDescription("Zarządzaj lobby Tysiąc")
            .AddOption(new SlashCommandOptionBuilder()
                .WithName("create")
                .WithDescription("Utwórz lobby dla tego kanału")
                .WithType(ApplicationCommandOptionType.SubCommand))
            .AddOption(new SlashCommandOptionBuilder()
                .WithName("join")
                .WithDescription("Dołącz do lobby tego kanału")
                .WithType(ApplicationCommandOptionType.SubCommand))
            .AddOption(new SlashCommandOptionBuilder()
                .WithName("invite")
                .WithDescription("Zaproś graczy do lobby (tylko host)")
                .WithType(ApplicationCommandOptionType.SubCommand)
                .AddOption("user", ApplicationCommandOptionType.User, "Użytkownik do zaproszenia", isRequired: false))
            .AddOption(new SlashCommandOptionBuilder()
                .WithName("info")
                .WithDescription("Informacje o lobby tego kanału")
                .WithType(ApplicationCommandOptionType.SubCommand))
            .AddOption(new SlashCommandOptionBuilder()
                .WithName("list")
                .WithDescription("Lista publicznych lobby")
                .WithType(ApplicationCommandOptionType.SubCommand))
            .AddOption(new SlashCommandOptionBuilder()
                .WithName("close")
                .WithDescription("Zamknij lobby kanału (tylko host)")
                .WithType(ApplicationCommandOptionType.SubCommand))
            .Build();

        var guildIdStr = _configuration["DISCORD_GUILD_ID"] ?? _configuration["Discord:GuildId"];
        if (!string.IsNullOrWhiteSpace(guildIdStr) && ulong.TryParse(guildIdStr, out var guildId))
        {
            var guild = _client.GetGuild(guildId);
            if (guild != null)
            {
                await guild.CreateApplicationCommandAsync(lobbyCommand);
                Log.Information("Registered Discord slash commands for guild {GuildId}", guildId);
            }
            else
            {
                Log.Warning("Discord guild {GuildId} not found — skipping command registration", guildId);
            }
        }
        else
        {
            await _client.CreateGlobalApplicationCommandAsync(lobbyCommand);
            Log.Information("Registered global Discord slash commands");
        }
    }

    private static string? GetInteractionChannelId(SocketSlashCommand command)
    {
        return command.ChannelId?.ToString();
    }

    private async Task HandleInteractionAsync(SocketInteraction interaction)
    {
        if (interaction is not SocketSlashCommand slashCommand)
            return;

        if (slashCommand.CommandName != "lobby")
            return;

        try
        {
            var subCommand = slashCommand.Data.Options.FirstOrDefault()?.Name;
            if (string.IsNullOrWhiteSpace(subCommand))
            {
                await slashCommand.RespondAsync("Nieznana podkomenda.", ephemeral: true);
                return;
            }

            switch (subCommand)
            {
                case "create":
                    await HandleCreateAsync(slashCommand);
                    break;
                case "join":
                    await HandleJoinAsync(slashCommand);
                    break;
                case "invite":
                    await HandleInviteAsync(slashCommand);
                    break;
                case "info":
                    await HandleInfoAsync(slashCommand);
                    break;
                case "list":
                    await HandleListAsync(slashCommand);
                    break;
                case "close":
                    await HandleCloseAsync(slashCommand);
                    break;
                default:
                    await slashCommand.RespondAsync("Nieznana podkomenda.", ephemeral: true);
                    break;
            }
        }
        catch (Exception ex)
        {
            Log.Error(ex, "Discord slash command failed");
            if (!slashCommand.HasResponded)
                await slashCommand.RespondAsync("Wystąpił błąd podczas wykonywania komendy.", ephemeral: true);
        }
    }

    private async Task HandleCreateAsync(SocketSlashCommand command)
    {
        var channelId = GetInteractionChannelId(command);
        if (channelId == null)
        {
            await command.RespondAsync("Ta komenda działa tylko na kanale serwera.", ephemeral: true);
            return;
        }

        var hostId = command.User.Id.ToString();

        try
        {
            var lobby = _lobbyBridge.CreateChannelLobby(channelId, hostId, code =>
            {
                try
                {
                    _lobbyManager.GetRoom(code);
                    return true;
                }
                catch (HubException)
                {
                    return false;
                }
            });

            await command.RespondAsync(
                $"Lobby utworzone! Kod: **{lobby.RoomCode}**\n" +
                "Otwórz Activity **Tysiąc**, aby dołączyć jako host.\n" +
                "Inni gracze mogą użyć `/lobby join` w tym kanale, a następnie otworzyć Activity.");
        }
        catch (InvalidOperationException ex)
        {
            await command.RespondAsync(ex.Message, ephemeral: true);
        }
    }

    private async Task HandleJoinAsync(SocketSlashCommand command)
    {
        var channelId = GetInteractionChannelId(command);
        if (channelId == null)
        {
            await command.RespondAsync("Ta komenda działa tylko na kanale serwera.", ephemeral: true);
            return;
        }

        var userId = command.User.Id.ToString();
        var lobby = _lobbyBridge.GetChannelLobby(channelId);

        if (lobby == null)
        {
            await command.RespondAsync("Brak aktywnego lobby na tym kanale. Użyj `/lobby create`.", ephemeral: true);
            return;
        }

        _lobbyBridge.AddInvitedUser(channelId, userId);
        await command.RespondAsync(
            $"Zapisano do lobby **{lobby.RoomCode}**.\nOtwórz Activity **Tysiąc**, aby dołączyć do gry.",
            ephemeral: true);
    }

    private async Task HandleInviteAsync(SocketSlashCommand command)
    {
        var channelId = GetInteractionChannelId(command);
        if (channelId == null)
        {
            await command.RespondAsync("Ta komenda działa tylko na kanale serwera.", ephemeral: true);
            return;
        }

        var hostId = command.User.Id.ToString();
        var lobby = _lobbyBridge.GetChannelLobby(channelId);

        if (lobby == null)
        {
            await command.RespondAsync("Brak aktywnego lobby na tym kanale.", ephemeral: true);
            return;
        }

        if (lobby.HostDiscordUserId != hostId)
        {
            await command.RespondAsync("Tylko host może zapraszać graczy.", ephemeral: true);
            return;
        }

        var userIds = command.Data.Options
            .FirstOrDefault()
            ?.Options
            .Where(o => o.Name == "user")
            .Select(o => o.Value)
            .OfType<IUser>()
            .Select(u => u.Id.ToString())
            .Distinct()
            .ToList() ?? [];

        if (userIds.Count == 0)
        {
            await command.RespondAsync("Podaj co najmniej jednego użytkownika (opcja `user`).", ephemeral: true);
            return;
        }

        var added = _lobbyBridge.InviteUsers(channelId, hostId, userIds);
        if (added < 0)
        {
            await command.RespondAsync("Tylko host może zapraszać graczy.", ephemeral: true);
            return;
        }

        var mentions = string.Join(", ", userIds.Select(id => $"<@{id}>"));
        await command.RespondAsync($"Zaproszono {added} graczy do lobby **{lobby.RoomCode}**: {mentions}");
    }

    private async Task HandleInfoAsync(SocketSlashCommand command)
    {
        var channelId = GetInteractionChannelId(command);
        if (channelId == null)
        {
            await command.RespondAsync("Ta komenda działa tylko na kanale serwera.", ephemeral: true);
            return;
        }

        var lobby = _lobbyBridge.GetChannelLobby(channelId);

        if (lobby == null)
        {
            await command.RespondAsync("Brak aktywnego lobby na tym kanale.", ephemeral: true);
            return;
        }

        var inGameLobby = false;
        try
        {
            _lobbyManager.GetRoom(lobby.RoomCode);
            inGameLobby = true;
        }
        catch (HubException)
        {
            // lobby session exists but no players connected yet
        }

        await command.RespondAsync(
            $"**Lobby {lobby.RoomCode}**\n" +
            $"Host: <@{lobby.HostDiscordUserId}>\n" +
            $"Zaproszeni: {lobby.InvitedUserIds.Count}\n" +
            $"Status: {(inGameLobby ? "gracze w lobby" : "oczekiwanie na Activity")}\n" +
            $"Utworzono: <t:{((DateTimeOffset)lobby.CreatedAt).ToUnixTimeSeconds()}:R>",
            ephemeral: true);
    }

    private async Task HandleListAsync(SocketSlashCommand command)
    {
        var lobbies = _lobbyManager.GetPublicLobbies();
        if (lobbies.Count == 0)
        {
            await command.RespondAsync("Brak publicznych lobby.", ephemeral: true);
            return;
        }

        var lines = lobbies.Take(10).Select(l =>
            $"**{l.Code}** — {l.PlayerCount}/{l.MaxPlayers} graczy ({l.GameMode}){(l.HasPassword ? " 🔒" : "")}");
        await command.RespondAsync("Publiczne lobby:\n" + string.Join("\n", lines), ephemeral: true);
    }

    private async Task HandleCloseAsync(SocketSlashCommand command)
    {
        var channelId = GetInteractionChannelId(command);
        if (channelId == null)
        {
            await command.RespondAsync("Ta komenda działa tylko na kanale serwera.", ephemeral: true);
            return;
        }

        var userId = command.User.Id.ToString();
        var lobby = _lobbyBridge.GetChannelLobby(channelId);

        if (lobby == null)
        {
            await command.RespondAsync("Brak aktywnego lobby na tym kanale.", ephemeral: true);
            return;
        }

        if (!_lobbyBridge.CloseChannelLobby(channelId, userId))
        {
            await command.RespondAsync("Tylko host może zamknąć lobby.", ephemeral: true);
            return;
        }

        await command.RespondAsync($"Lobby **{lobby.RoomCode}** zostało zamknięte.");
    }
}

using GameServer.Utils;

namespace GameServer.Services;

public sealed record DiscordChannelLobby(
    string ChannelId,
    string RoomCode,
    string HostDiscordUserId,
    HashSet<string> InvitedUserIds,
    DateTime CreatedAt
);

public class DiscordLobbyBridge
{
    private readonly object _lock = new();
    private readonly Dictionary<string, DiscordChannelLobby> _byChannel = new();
    private readonly Dictionary<string, string> _channelIdByRoomCode = new();

    public DiscordChannelLobby CreateChannelLobby(string channelId, string hostDiscordUserId, Func<string, bool> isRoomCodeTaken)
    {
        lock (_lock)
        {
            if (_byChannel.TryGetValue(channelId, out var existing))
                throw new InvalidOperationException($"Kanał ma już aktywne lobby (kod: {existing.RoomCode}).");

            string roomCode;
            do
            {
                roomCode = RandomUtils.GenerateRoomCode();
            } while (isRoomCodeTaken(roomCode) || _channelIdByRoomCode.ContainsKey(roomCode));

            var invited = new HashSet<string> { hostDiscordUserId };
            var lobby = new DiscordChannelLobby(channelId, roomCode, hostDiscordUserId, invited, DateTime.UtcNow);
            _byChannel[channelId] = lobby;
            _channelIdByRoomCode[roomCode] = channelId;
            return lobby;
        }
    }

    public DiscordChannelLobby? GetChannelLobby(string channelId)
    {
        lock (_lock)
        {
            return _byChannel.GetValueOrDefault(channelId);
        }
    }

    public DiscordChannelLobby? GetLobbyByRoomCode(string roomCode)
    {
        lock (_lock)
        {
            if (!_channelIdByRoomCode.TryGetValue(roomCode, out var channelId))
                return null;
            return _byChannel.GetValueOrDefault(channelId);
        }
    }

    public bool AddInvitedUser(string channelId, string discordUserId)
    {
        lock (_lock)
        {
            if (!_byChannel.TryGetValue(channelId, out var lobby))
                return false;
            lobby.InvitedUserIds.Add(discordUserId);
            return true;
        }
    }

    public int InviteUsers(string channelId, string hostDiscordUserId, IEnumerable<string> discordUserIds)
    {
        lock (_lock)
        {
            if (!_byChannel.TryGetValue(channelId, out var lobby))
                return 0;
            if (lobby.HostDiscordUserId != hostDiscordUserId)
                return -1;

            var added = 0;
            foreach (var userId in discordUserIds)
            {
                if (lobby.InvitedUserIds.Add(userId))
                    added++;
            }
            return added;
        }
    }

    public bool CloseChannelLobby(string channelId, string requesterDiscordUserId)
    {
        lock (_lock)
        {
            if (!_byChannel.TryGetValue(channelId, out var lobby))
                return false;
            if (lobby.HostDiscordUserId != requesterDiscordUserId)
                return false;

            _byChannel.Remove(channelId);
            _channelIdByRoomCode.Remove(lobby.RoomCode);
            return true;
        }
    }

    public void CloseByRoomCode(string roomCode)
    {
        lock (_lock)
        {
            if (!_channelIdByRoomCode.TryGetValue(roomCode, out var channelId))
                return;
            _byChannel.Remove(channelId);
            _channelIdByRoomCode.Remove(roomCode);
        }
    }

    public bool CanJoin(string channelId, string discordUserId)
    {
        lock (_lock)
        {
            if (!_byChannel.TryGetValue(channelId, out var lobby))
                return false;
            return lobby.HostDiscordUserId == discordUserId || lobby.InvitedUserIds.Contains(discordUserId);
        }
    }

    public bool IsHost(string channelId, string discordUserId)
    {
        lock (_lock)
        {
            return _byChannel.TryGetValue(channelId, out var lobby) && lobby.HostDiscordUserId == discordUserId;
        }
    }
}

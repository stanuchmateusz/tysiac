using System.Net.Http.Headers;
using System.Text.Json.Serialization;

namespace GameServer.Services.Auth;

public sealed record DiscordIdentity(string Id, string Username, string? AvatarUrl);

public enum DiscordLinkStatus
{
    Created,
    SignedIn,
    Linked,
    Conflict,
    InvalidToken
}

public sealed record DiscordLinkResult(DiscordLinkStatus Status, Data.UserAccount? User);

public class DiscordUserClient(HttpClient http)
{
    public async Task<DiscordIdentity?> FetchAsync(string accessToken, CancellationToken ct = default)
    {
        using var request = new HttpRequestMessage(HttpMethod.Get, "https://discord.com/api/users/@me");
        request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        using var response = await http.SendAsync(request, ct);
        if (!response.IsSuccessStatusCode)
            return null;

        var me = await response.Content.ReadFromJsonAsync<DiscordMe>(cancellationToken: ct);
        if (me == null || string.IsNullOrWhiteSpace(me.Id))
            return null;

        var avatar = string.IsNullOrWhiteSpace(me.Avatar)
            ? null
            : $"https://cdn.discordapp.com/avatars/{me.Id}/{me.Avatar}.png";
        return new DiscordIdentity(me.Id, me.Username ?? "", avatar);
    }

    private sealed class DiscordMe
    {
        [JsonPropertyName("id")]
        public string? Id { get; set; }
        [JsonPropertyName("username")]
        public string? Username { get; set; }
        [JsonPropertyName("avatar")]
        public string? Avatar { get; set; }
    }
}

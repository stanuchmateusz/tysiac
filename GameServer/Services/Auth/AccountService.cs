using GameServer.Data;
using Microsoft.EntityFrameworkCore;

namespace GameServer.Services.Auth;

public class AccountService(AppDbContext db)
{
    public Task<UserAccount?> FindAsync(Guid id, CancellationToken ct = default) =>
        db.Users.FirstOrDefaultAsync(u => u.Id == id, ct);

    public async Task<bool> UpdateDisplayNameAsync(UserAccount user, string displayName, CancellationToken ct = default)
    {
        if (!NicknameRules.IsValid(displayName) || user.DisplayName == displayName)
            return false;
        user.DisplayName = displayName;
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task<ProfileDto?> GetProfileAsync(Guid id, CancellationToken ct = default)
    {
        var user = await db.Users
            .Include(u => u.Passkeys)
            .FirstOrDefaultAsync(u => u.Id == id, ct);
        return user == null ? null : ToDto(user);
    }

    public static ProfileDto ToDto(UserAccount user) => new()
    {
        Id = user.Id,
        DisplayName = user.DisplayName,
        Avatar = user.Avatar,
        DiscordLinked = !string.IsNullOrEmpty(user.DiscordUserId),
        HasPasskey = user.Passkeys.Count > 0
    };
}

public sealed class ProfileDto
{
    public Guid Id { get; set; }
    public string DisplayName { get; set; } = "";
    public string? Avatar { get; set; }
    public bool DiscordLinked { get; set; }
    public bool HasPasskey { get; set; }
}

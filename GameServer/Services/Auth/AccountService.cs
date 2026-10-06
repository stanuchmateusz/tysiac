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

        var lower = displayName.ToLower();
        if (await db.Users.AnyAsync(u => u.Id != user.Id && u.DisplayName.ToLower() == lower, ct))
            return false;

        user.DisplayName = displayName;
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task<bool> UpdateEmailAsync(UserAccount user, string? email, CancellationToken ct = default)
    {
        var normalized = string.IsNullOrWhiteSpace(email) ? null : email.Trim().ToLowerInvariant();
        if (normalized == user.Email)
            return true;

        if (normalized != null)
        {
            if (!normalized.Contains('@') || normalized.Length > 128)
                return false;

            if (await db.Users.AnyAsync(u => u.Id != user.Id && u.Email == normalized, ct))
                return false;
        }

        user.Email = normalized;
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task<bool> SetPasswordAsync(UserAccount user, string newPassword, PasswordService passwordService, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(newPassword) || newPassword.Length < 6)
            return false;

        user.PasswordHash = passwordService.HashPassword(user, newPassword);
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
        Email = user.Email,
        Avatar = user.Avatar,
        DiscordLinked = !string.IsNullOrEmpty(user.DiscordUserId),
        GoogleLinked = !string.IsNullOrEmpty(user.GoogleSubjectId),
        HasPasskey = user.Passkeys.Count > 0,
        HasPassword = !string.IsNullOrEmpty(user.PasswordHash)
    };
}

public sealed class ProfileDto
{
    public Guid Id { get; set; }
    public string DisplayName { get; set; } = "";
    public string? Email { get; set; }
    public string? Avatar { get; set; }
    public bool DiscordLinked { get; set; }
    public bool GoogleLinked { get; set; }
    public bool HasPasskey { get; set; }
    public bool HasPassword { get; set; }
}

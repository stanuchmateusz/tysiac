using GameServer.Data;
using Microsoft.EntityFrameworkCore;

namespace GameServer.Services.Auth;

public enum GoogleLinkStatus
{
    Created,
    SignedIn,
    Linked,
    Conflict,
    InvalidToken
}

public record GoogleLinkResult(GoogleLinkStatus Status, UserAccount? User);

public class GoogleAccountLinker(AppDbContext db)
{
    public async Task<GoogleLinkResult> LinkAsync(GoogleIdentity identity, Guid? currentUserId, CancellationToken ct = default)
    {
        var existing = await db.Users.Include(u => u.Passkeys)
            .FirstOrDefaultAsync(u => u.GoogleSubjectId == identity.Sub, ct);

        if (currentUserId == null)
            return await SignInOrCreateAsync(identity, existing, ct);

        var current = await db.Users.Include(u => u.Passkeys)
            .FirstOrDefaultAsync(u => u.Id == currentUserId, ct);
        if (current == null)
            return new GoogleLinkResult(GoogleLinkStatus.InvalidToken, null);

        if (existing != null && existing.Id != current.Id)
            return new GoogleLinkResult(GoogleLinkStatus.Conflict, null);

        if (existing == null)
        {
            current.GoogleSubjectId = identity.Sub;
            if (string.IsNullOrEmpty(current.Email) && !string.IsNullOrEmpty(identity.Email))
                current.Email = identity.Email.ToLowerInvariant();
            if (string.IsNullOrEmpty(current.Avatar) && identity.Picture != null)
                current.Avatar = identity.Picture;
            await db.SaveChangesAsync(ct);
        }

        return new GoogleLinkResult(GoogleLinkStatus.Linked, current);
    }

    private async Task<GoogleLinkResult> SignInOrCreateAsync(GoogleIdentity identity, UserAccount? existing, CancellationToken ct)
    {
        if (existing != null)
        {
            bool modified = false;
            if (identity.Picture != null && existing.Avatar != identity.Picture)
            {
                existing.Avatar = identity.Picture;
                modified = true;
            }
            if (!string.IsNullOrEmpty(identity.Email) && existing.Email != identity.Email.ToLowerInvariant())
            {
                existing.Email = identity.Email.ToLowerInvariant();
                modified = true;
            }
            if (modified)
            {
                await db.SaveChangesAsync(ct);
            }
            return new GoogleLinkResult(GoogleLinkStatus.SignedIn, existing);
        }

        if (!string.IsNullOrWhiteSpace(identity.Email))
        {
            var emailLower = identity.Email.Trim().ToLowerInvariant();
            var byEmail = await db.Users.Include(u => u.Passkeys)
                .FirstOrDefaultAsync(u => u.Email == emailLower, ct);
            if (byEmail != null)
            {
                byEmail.GoogleSubjectId = identity.Sub;
                if (string.IsNullOrEmpty(byEmail.Avatar) && identity.Picture != null)
                    byEmail.Avatar = identity.Picture;
                await db.SaveChangesAsync(ct);
                return new GoogleLinkResult(GoogleLinkStatus.SignedIn, byEmail);
            }
        }

        var baseName = NicknameRules.FromExternal(identity.Name ?? identity.Email?.Split('@')[0] ?? "gracz");
        var displayName = baseName;
        int suffix = 1;
        while (await db.Users.AnyAsync(u => u.DisplayName.ToLower() == displayName.ToLower(), ct))
        {
            suffix++;
            var candidate = $"{baseName}{suffix}";
            if (candidate.Length > 25)
            {
                var trimLen = 25 - suffix.ToString().Length;
                candidate = $"{baseName[..Math.Max(3, trimLen)]}{suffix}";
            }
            displayName = candidate;
        }

        var user = new UserAccount
        {
            Id = Guid.NewGuid(),
            DisplayName = displayName,
            Email = identity.Email?.Trim().ToLowerInvariant(),
            Avatar = identity.Picture,
            GoogleSubjectId = identity.Sub,
            CreatedAt = DateTimeOffset.UtcNow
        };
        db.Users.Add(user);
        await db.SaveChangesAsync(ct);
        return new GoogleLinkResult(GoogleLinkStatus.Created, user);
    }
}

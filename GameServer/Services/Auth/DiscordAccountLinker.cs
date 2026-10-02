using GameServer.Data;
using Microsoft.EntityFrameworkCore;

namespace GameServer.Services.Auth;

public class DiscordAccountLinker(AppDbContext db)
{
    public async Task<DiscordLinkResult> LinkAsync(DiscordIdentity identity, Guid? currentUserId, CancellationToken ct = default)
    {
        var existing = await db.Users.Include(u => u.Passkeys)
            .FirstOrDefaultAsync(u => u.DiscordUserId == identity.Id, ct);

        if (currentUserId == null)
            return await SignInOrCreateAsync(identity, existing, ct);

        var current = await db.Users.Include(u => u.Passkeys)
            .FirstOrDefaultAsync(u => u.Id == currentUserId, ct);
        if (current == null)
            return new DiscordLinkResult(DiscordLinkStatus.InvalidToken, null);

        if (existing != null && existing.Id != current.Id)
            return new DiscordLinkResult(DiscordLinkStatus.Conflict, null);

        if (existing == null)
        {
            current.DiscordUserId = identity.Id;
            if (string.IsNullOrEmpty(current.Avatar) && identity.AvatarUrl != null)
                current.Avatar = identity.AvatarUrl;
            await db.SaveChangesAsync(ct);
        }

        return new DiscordLinkResult(DiscordLinkStatus.Linked, current);
    }

    private async Task<DiscordLinkResult> SignInOrCreateAsync(DiscordIdentity identity, UserAccount? existing, CancellationToken ct)
    {
        if (existing != null)
        {
            if (identity.AvatarUrl != null && existing.Avatar != identity.AvatarUrl)
            {
                existing.Avatar = identity.AvatarUrl;
                await db.SaveChangesAsync(ct);
            }
            return new DiscordLinkResult(DiscordLinkStatus.SignedIn, existing);
        }

        var user = new UserAccount
        {
            Id = Guid.NewGuid(),
            DisplayName = NicknameRules.FromExternal(identity.Username),
            Avatar = identity.AvatarUrl,
            DiscordUserId = identity.Id,
            CreatedAt = DateTimeOffset.UtcNow
        };
        db.Users.Add(user);
        await db.SaveChangesAsync(ct);
        return new DiscordLinkResult(DiscordLinkStatus.Created, user);
    }
}

public class DiscordLogin(DiscordUserClient client, DiscordAccountLinker linker)
{
    public async Task<DiscordLinkResult> CompleteAsync(string accessToken, Guid? currentUserId, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(accessToken))
            return new DiscordLinkResult(DiscordLinkStatus.InvalidToken, null);

        var identity = await client.FetchAsync(accessToken, ct);
        if (identity == null)
            return new DiscordLinkResult(DiscordLinkStatus.InvalidToken, null);

        return await linker.LinkAsync(identity, currentUserId, ct);
    }
}

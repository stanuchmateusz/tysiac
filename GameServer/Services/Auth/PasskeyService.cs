using Fido2NetLib;
using Fido2NetLib.Objects;
using GameServer.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace GameServer.Services.Auth;

public sealed class PasskeyOptionsResult
{
    public required string RequestId { get; init; }
    public CredentialCreateOptions? Creation { get; init; }
    public AssertionOptions? Assertion { get; init; }
}

public class PasskeyException(string message) : Exception(message);

public class PasskeyService(AppDbContext db, IMemoryCache cache, WebAuthnFactory webAuthn)
{
    private static readonly TimeSpan CeremonyTtl = TimeSpan.FromMinutes(5);

    public async Task<PasskeyOptionsResult> BeginRegistrationAsync(string displayName, Guid? existingUserId, CancellationToken ct = default)
    {
        Guid userId;
        List<PublicKeyCredentialDescriptor> exclude = [];
        if (existingUserId != null)
        {
            var user = await db.Users.Include(u => u.Passkeys).FirstOrDefaultAsync(u => u.Id == existingUserId, ct)
                       ?? throw new PasskeyException("Brak konta");
            userId = user.Id;
            displayName = user.DisplayName;
            exclude = user.Passkeys.Select(ToDescriptor).ToList();
        }
        else
        {
            if (!NicknameRules.IsValid(displayName))
                throw new PasskeyException("Nieprawidłowy pseudonim");
            userId = Guid.NewGuid();
        }

        var ceremonyContext = webAuthn.Current();
        var options = ceremonyContext.CreateLibrary().RequestNewCredential(new RequestNewCredentialParams
        {
            User = new Fido2User
            {
                Id = userId.ToByteArray(),
                Name = displayName,
                DisplayName = displayName
            },
            ExcludeCredentials = exclude,
            AuthenticatorSelection = new AuthenticatorSelection
            {
                ResidentKey = ResidentKeyRequirement.Required,
                UserVerification = UserVerificationRequirement.Preferred
            },
            AttestationPreference = AttestationConveyancePreference.None
        });

        var requestId = Guid.NewGuid().ToString("N");
        cache.Set(RegKey(requestId), new RegistrationCeremony(options, userId, displayName, existingUserId != null, ceremonyContext), CeremonyTtl);
        return new PasskeyOptionsResult { RequestId = requestId, Creation = options };
    }

    public async Task<UserAccount> FinishRegistrationAsync(string requestId, AuthenticatorAttestationRawResponse attestation, CancellationToken ct = default)
    {
        if (!cache.TryGetValue(RegKey(requestId), out RegistrationCeremony? ceremony) || ceremony == null)
            throw new PasskeyException("Ceremonia wygasła");
        cache.Remove(RegKey(requestId));

        var created = await ceremony.WebAuthn.CreateLibrary().MakeNewCredentialAsync(new MakeNewCredentialParams
        {
            AttestationResponse = attestation,
            OriginalOptions = ceremony.Options,
            IsCredentialIdUniqueToUserCallback = async (args, token) =>
            {
                var candidates = await db.PasskeyCredentials.AsNoTracking().ToListAsync(token);
                var match = candidates.FirstOrDefault(c => c.CredentialId.SequenceEqual(args.CredentialId));
                if (match == null)
                    return true;
                return ceremony.ExistingUser && match.UserId == ceremony.UserId;
            }
        }, ct);

        UserAccount user;
        if (ceremony.ExistingUser)
        {
            user = await db.Users.Include(u => u.Passkeys).FirstOrDefaultAsync(u => u.Id == ceremony.UserId, ct)
                   ?? throw new PasskeyException("Brak konta");
        }
        else
        {
            user = new UserAccount
            {
                Id = ceremony.UserId,
                DisplayName = ceremony.DisplayName,
                CreatedAt = DateTimeOffset.UtcNow
            };
            db.Users.Add(user);
        }

        var existingKey = user.Passkeys.FirstOrDefault(p => p.CredentialId.SequenceEqual(created.Id));
        if (existingKey != null)
        {
            existingKey.PublicKey = created.PublicKey;
            existingKey.SignCount = created.SignCount;
            if (created.AaGuid != Guid.Empty)
                existingKey.AaGuid = created.AaGuid;
            if (created.Transports != null)
                existingKey.Transports = string.Join(',', created.Transports);
        }
        else
        {
            user.Passkeys.Add(new PasskeyCredential
            {
                Id = Guid.NewGuid(),
                UserId = user.Id,
                CredentialId = created.Id,
                PublicKey = created.PublicKey,
                SignCount = created.SignCount,
                AaGuid = created.AaGuid == Guid.Empty ? null : created.AaGuid,
                Transports = created.Transports == null ? null : string.Join(',', created.Transports),
                CreatedAt = DateTimeOffset.UtcNow
            });
        }
        await db.SaveChangesAsync(ct);
        return user;
    }

    public PasskeyOptionsResult BeginLogin()
    {
        var ceremonyContext = webAuthn.Current();
        var options = ceremonyContext.CreateLibrary().GetAssertionOptions(new GetAssertionOptionsParams
        {
            AllowedCredentials = [],
            UserVerification = UserVerificationRequirement.Preferred
        });
        var requestId = Guid.NewGuid().ToString("N");
        cache.Set(LoginKey(requestId), new LoginCeremony(options, ceremonyContext), CeremonyTtl);
        return new PasskeyOptionsResult { RequestId = requestId, Assertion = options };
    }

    public async Task<UserAccount> FinishLoginAsync(string requestId, AuthenticatorAssertionRawResponse assertion, CancellationToken ct = default)
    {
        if (!cache.TryGetValue(LoginKey(requestId), out LoginCeremony? ceremony) || ceremony == null)
            throw new PasskeyException("Ceremonia wygasła");
        cache.Remove(LoginKey(requestId));

        var credential = await FindCredentialAsync(assertion.RawId, ct)
                         ?? throw new PasskeyException("Nieznany klucz");

        var result = await ceremony.WebAuthn.CreateLibrary().MakeAssertionAsync(new MakeAssertionParams
        {
            AssertionResponse = assertion,
            OriginalOptions = ceremony.Options,
            StoredPublicKey = credential.PublicKey,
            StoredSignatureCounter = (uint)credential.SignCount,
            IsUserHandleOwnerOfCredentialIdCallback = (args, _) =>
            {
                if (args.UserHandle == null || args.UserHandle.Length == 0)
                    return Task.FromResult(true);
                return Task.FromResult(args.UserHandle.SequenceEqual(credential.UserId.ToByteArray()));
            }
        }, ct);

        credential.SignCount = result.SignCount;
        await db.SaveChangesAsync(ct);
        return credential.User;
    }

    private async Task<PasskeyCredential?> FindCredentialAsync(byte[] rawId, CancellationToken ct)
    {
        var candidates = await db.PasskeyCredentials.Include(c => c.User).ThenInclude(u => u.Passkeys).ToListAsync(ct);
        return candidates.FirstOrDefault(c => c.CredentialId.SequenceEqual(rawId));
    }

    private static PublicKeyCredentialDescriptor ToDescriptor(PasskeyCredential credential) =>
        new(credential.CredentialId);

    private static string RegKey(string requestId) => "fido:reg:" + requestId;
    private static string LoginKey(string requestId) => "fido:login:" + requestId;

    private sealed record RegistrationCeremony(
        CredentialCreateOptions Options,
        Guid UserId,
        string DisplayName,
        bool ExistingUser,
        WebAuthnCeremonyContext WebAuthn);

    private sealed record LoginCeremony(AssertionOptions Options, WebAuthnCeremonyContext WebAuthn);
}

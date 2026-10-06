using Microsoft.Extensions.Configuration;

namespace GameServer.Services.Auth;

public class GoogleLogin(GoogleUserClient client, GoogleAccountLinker linker, IConfiguration configuration)
{
    public async Task<GoogleLinkResult> CompleteAsync(GoogleSessionRequest request, Guid? currentUserId, CancellationToken ct = default)
    {
        var clientId = configuration["GOOGLE_CLIENT_ID"];
        var clientSecret = configuration["GOOGLE_CLIENT_SECRET"];
        var defaultRedirectUri = configuration["GOOGLE_REDIRECT_URI"];

        GoogleIdentity? identity = null;

        if (!string.IsNullOrWhiteSpace(request.IdToken))
        {
            identity = await client.FetchFromIdTokenAsync(request.IdToken, clientId, ct);
        }

        if (identity == null && !string.IsNullOrWhiteSpace(request.AccessToken))
        {
            identity = await client.FetchFromAccessTokenAsync(request.AccessToken, ct);
        }

        if (identity == null && !string.IsNullOrWhiteSpace(request.Code))
        {
            var redirectUri = !string.IsNullOrWhiteSpace(request.RedirectUri) ? request.RedirectUri : defaultRedirectUri;
            if (!string.IsNullOrWhiteSpace(clientId) && !string.IsNullOrWhiteSpace(clientSecret) && !string.IsNullOrWhiteSpace(redirectUri))
            {
                var token = await client.ExchangeCodeAsync(request.Code, clientId, clientSecret, redirectUri, ct);
                if (token != null)
                {
                    if (!string.IsNullOrWhiteSpace(token.IdToken))
                    {
                        identity = await client.FetchFromIdTokenAsync(token.IdToken, clientId, ct);
                    }
                    if (identity == null && !string.IsNullOrWhiteSpace(token.AccessToken))
                    {
                        identity = await client.FetchFromAccessTokenAsync(token.AccessToken, ct);
                    }
                }
            }
        }

        if (identity == null)
            return new GoogleLinkResult(GoogleLinkStatus.InvalidToken, null);

        return await linker.LinkAsync(identity, currentUserId, ct);
    }
}

public sealed class GoogleSessionRequest
{
    public string? Code { get; set; }
    public string? RedirectUri { get; set; }
    public string? IdToken { get; set; }
    public string? AccessToken { get; set; }
}

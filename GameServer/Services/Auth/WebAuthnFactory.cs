using Fido2NetLib;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;

namespace GameServer.Services.Auth;

public sealed class WebAuthnCeremonyContext
{
    public required string RpId { get; init; }
    public required string RpName { get; init; }
    public required HashSet<string> Origins { get; init; }

    public Fido2 CreateLibrary() => new(new Fido2Configuration
    {
        RPID = RpId,
        RPName = RpName,
        Origins = Origins
    });
}

public class WebAuthnFactory(IHttpContextAccessor http, IConfiguration config)
{
    public WebAuthnCeremonyContext Current()
    {
        var request = http.HttpContext?.Request;
        var origins = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        AddConfigured(origins, config["WEBAUTHN_ORIGINS"]);

        var originHeader = request?.Headers.Origin.ToString();
        if (!string.IsNullOrWhiteSpace(originHeader))
            AddOrigin(origins, originHeader);

        var referer = request?.Headers.Referer.ToString();
        if (!string.IsNullOrWhiteSpace(referer) && Uri.TryCreate(referer, UriKind.Absolute, out var refererUri))
            AddOrigin(origins, refererUri.GetLeftPart(UriPartial.Authority));

        var host = GetEffectiveHost(request);
        if (!string.IsNullOrWhiteSpace(host) && !host.Equals("localhost", StringComparison.OrdinalIgnoreCase))
        {
            AddOrigin(origins, $"https://{host}");
            AddOrigin(origins, $"http://{host}");
        }

        var configuredRpId = config["WEBAUTHN_RP_ID"];
        if (!string.IsNullOrWhiteSpace(configuredRpId) && !configuredRpId.Equals("localhost", StringComparison.OrdinalIgnoreCase))
        {
            AddOrigin(origins, $"https://{configuredRpId}");
            AddOrigin(origins, $"http://{configuredRpId}");
        }

        if (origins.Count == 0)
        {
            origins.Add("http://localhost:5173");
            origins.Add("https://localhost:5173");
        }

        var rpId = ResolveRpId(configuredRpId, host);
        var rpName = config["WEBAUTHN_RP_NAME"];
        return new WebAuthnCeremonyContext
        {
            RpId = rpId,
            RpName = string.IsNullOrWhiteSpace(rpName) ? "Tysiac" : rpName,
            Origins = origins
        };
    }

    public static string? GetEffectiveHost(HttpRequest? request)
    {
        if (request == null) return null;
        var forwardedHost = request.Headers["X-Forwarded-Host"].ToString();
        if (!string.IsNullOrWhiteSpace(forwardedHost))
        {
            var first = forwardedHost.Split(',')[0].Trim();
            if (!string.IsNullOrWhiteSpace(first))
            {
                return first.Split(':')[0];
            }
        }
        return request.Host.Host;
    }

    public static string ResolveRpId(string? configured, string? host)
    {
        var effectiveHost = string.IsNullOrWhiteSpace(host) ? "localhost" : host;
        if (string.IsNullOrWhiteSpace(configured))
            return effectiveHost;

        if (configured.Equals("localhost", StringComparison.OrdinalIgnoreCase))
            return effectiveHost;

        if (effectiveHost.Equals("localhost", StringComparison.OrdinalIgnoreCase)
            || effectiveHost.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase)
            || effectiveHost.Equals("backend", StringComparison.OrdinalIgnoreCase))
            return configured;

        if (effectiveHost.Equals(configured, StringComparison.OrdinalIgnoreCase)
            || effectiveHost.EndsWith("." + configured, StringComparison.OrdinalIgnoreCase))
            return configured;

        return effectiveHost;
    }

    private static void AddOrigin(HashSet<string> origins, string? origin)
    {
        if (string.IsNullOrWhiteSpace(origin))
            return;
        var trimmed = origin.Trim().TrimEnd('/');
        if (!string.IsNullOrWhiteSpace(trimmed))
            origins.Add(trimmed);
    }

    private static void AddConfigured(HashSet<string> origins, string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return;
        foreach (var part in raw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            AddOrigin(origins, part);
    }
}

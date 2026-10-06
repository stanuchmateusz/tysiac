using Fido2NetLib;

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
        var origins = new HashSet<string>(StringComparer.Ordinal);
        AddConfigured(origins, config["WEBAUTHN_ORIGINS"]);
        var originHeader = request?.Headers.Origin.ToString();
        if (!string.IsNullOrWhiteSpace(originHeader))
            origins.Add(originHeader);
        if (origins.Count == 0)
            origins.Add("http://localhost:5173");

        var rpName = config["WEBAUTHN_RP_NAME"];
        return new WebAuthnCeremonyContext
        {
            RpId = ResolveRpId(config["WEBAUTHN_RP_ID"], request?.Host.Host),
            RpName = string.IsNullOrWhiteSpace(rpName) ? "Tysiac" : rpName,
            Origins = origins
        };
    }

    public static string ResolveRpId(string? configured, string? host)
    {
        var effectiveHost = string.IsNullOrWhiteSpace(host) ? "localhost" : host;
        if (string.IsNullOrWhiteSpace(configured))
            return effectiveHost;
        if (effectiveHost.Equals(configured, StringComparison.OrdinalIgnoreCase)
            || effectiveHost.EndsWith("." + configured, StringComparison.OrdinalIgnoreCase))
            return configured;
        return effectiveHost;
    }

    private static void AddConfigured(HashSet<string> origins, string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return;
        foreach (var part in raw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            origins.Add(part);
    }
}

namespace GameServer.Services;

/// <summary>
/// Parses SKIN_CODES env (skinId:code,skinId:code). Skins listed here require unlock;
/// skins not listed are treated as public by the client.
/// </summary>
public class SkinCodesService
{
    private readonly Dictionary<string, string> _skinToCode;
    private readonly Dictionary<string, string> _codeToSkin;

    public SkinCodesService(IConfiguration configuration)
    {
        _skinToCode = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        _codeToSkin = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        var raw = configuration["SKIN_CODES"];
        if (string.IsNullOrWhiteSpace(raw))
            return;

        foreach (var part in raw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
        {
            var colon = part.IndexOf(':');
            if (colon <= 0 || colon >= part.Length - 1)
                continue;

            var skinId = part[..colon].Trim();
            var code = part[(colon + 1)..].Trim();
            if (skinId.Length == 0 || code.Length == 0)
                continue;
            if (skinId.Equals("default", StringComparison.OrdinalIgnoreCase))
                continue;

            _skinToCode[skinId] = code;
            _codeToSkin[code] = skinId;
        }
    }

    public IReadOnlyCollection<string> LockedSkinIds => _skinToCode.Keys;

    public bool IsLocked(string skinId) =>
        !string.IsNullOrWhiteSpace(skinId)
        && !skinId.Equals("default", StringComparison.OrdinalIgnoreCase)
        && _skinToCode.ContainsKey(skinId);

    public string? TryUnlock(string? code)
    {
        if (string.IsNullOrWhiteSpace(code))
            return null;

        return _codeToSkin.TryGetValue(code.Trim(), out var skinId) ? skinId : null;
    }

    public IReadOnlyList<string> Resolve(IEnumerable<string>? codes)
    {
        if (codes is null)
            return [];

        var unlocked = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var code in codes)
        {
            var skinId = TryUnlock(code);
            if (skinId is not null)
                unlocked.Add(skinId);
        }

        return unlocked.OrderBy(id => id, StringComparer.OrdinalIgnoreCase).ToList();
    }
}

using System.Text.RegularExpressions;

namespace GameServer.Services.Auth;

public static partial class NicknameRules
{
    public static bool IsValid(string? nickname)
    {
        if (string.IsNullOrEmpty(nickname) || nickname.Length is < 3 or > 25)
            return false;
        return Allowed().IsMatch(nickname);
    }

    public static string FromExternal(string raw)
    {
        var cleaned = new string(raw.Where(c => AllowedChar(c)).ToArray()).Trim();
        if (cleaned.Length > 25)
            cleaned = cleaned[..25].Trim();
        if (cleaned.Length < 3)
            cleaned = $"{cleaned}gracz";
        if (cleaned.Length > 25)
            cleaned = cleaned[..25].Trim();
        return IsValid(cleaned) ? cleaned : "gracz";
    }

    private static bool AllowedChar(char c) =>
        char.IsAsciiLetterOrDigit(c) || c is ' ' or '_' || "ąćęłńóśźżĄĆĘŁŃÓŚŹŻ".Contains(c);

    [GeneratedRegex(@"^[a-zA-Z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ _]+$")]
    private static partial Regex Allowed();
}

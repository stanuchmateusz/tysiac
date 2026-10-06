namespace GameServer.Data;

public class UserAccount
{
    public Guid Id { get; set; }
    public string DisplayName { get; set; } = "";
    public string? Avatar { get; set; }
    public string? Email { get; set; }
    public string? PasswordHash { get; set; }
    public string? DiscordUserId { get; set; }
    public string? GoogleSubjectId { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public List<PasskeyCredential> Passkeys { get; set; } = [];
}

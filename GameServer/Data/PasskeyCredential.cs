namespace GameServer.Data;

public class PasskeyCredential
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public byte[] CredentialId { get; set; } = [];
    public byte[] PublicKey { get; set; } = [];
    public long SignCount { get; set; }
    public Guid? AaGuid { get; set; }
    public string? Transports { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public UserAccount User { get; set; } = null!;
}

using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.SignalR;

namespace GameServer.Services;

public class AdminAuthService(IConfiguration configuration)
{
    private readonly string? _adminToken = configuration["ADMIN_TOKEN"];

    public bool IsTokenValid(string? token)
    {
        if (string.IsNullOrEmpty(_adminToken) || string.IsNullOrEmpty(token))
            return false;

        return CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(_adminToken),
            Encoding.UTF8.GetBytes(token));
    }

    public void ValidateToken(string? token)
    {
        if (!IsTokenValid(token))
            throw new HubException("Unauthorized");
    }
}

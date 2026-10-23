using GameServer.Data;
using Microsoft.AspNetCore.Identity;

namespace GameServer.Services.Auth;

public class PasswordService
{
    private readonly PasswordHasher<UserAccount> _hasher = new();

    public string HashPassword(UserAccount user, string password) =>
        _hasher.HashPassword(user, password);

    public bool VerifyPassword(UserAccount user, string password)
    {
        if (string.IsNullOrEmpty(user.PasswordHash))
            return false;

        var result = _hasher.VerifyHashedPassword(user, user.PasswordHash, password);
        return result is PasswordVerificationResult.Success or PasswordVerificationResult.SuccessRehashNeeded;
    }
}

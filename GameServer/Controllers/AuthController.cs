using Fido2NetLib;
using Fido2NetLib.Exceptions;
using GameServer.Services.Auth;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

using GameServer.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using System.Security.Cryptography;

namespace GameServer.Controllers;

[ApiController]
[Route("api/auth")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class AuthController(
    PasskeyService passkeys,
    DiscordLogin discordLogin,
    GoogleLogin googleLogin,
    PasswordService passwords,
    AppDbContext db,
    IConfiguration configuration,
    ILogger<AuthController> logger) : ControllerBase
{
    [HttpGet("config")]
    public IActionResult GetConfig()
    {
        var googleClientId = configuration["GOOGLE_CLIENT_ID"];
        var discordClientId = configuration["DISCORD_CLIENT_ID"];
        return Ok(new
        {
            googleClientId = string.IsNullOrWhiteSpace(googleClientId) ? null : googleClientId,
            discordClientId = string.IsNullOrWhiteSpace(discordClientId) ? null : discordClientId,
            googleEnabled = !string.IsNullOrWhiteSpace(googleClientId),
            discordEnabled = !string.IsNullOrWhiteSpace(discordClientId)
        });
    }

    [HttpPost("register/password")]
    public async Task<IActionResult> RegisterPassword([FromBody] RegisterPasswordRequest request, CancellationToken ct)
    {
        if (AuthSession.CurrentUserId(User) != null)
            return Conflict(new { error = "already_signed_in" });

        var displayName = request.DisplayName?.Trim() ?? "";
        if (!NicknameRules.IsValid(displayName))
            return BadRequest(new { error = "Pseudonim musi mieć 3-25 znaków (dozwolone litery, cyfry, spacje, podkreślenia)" });

        if (string.IsNullOrWhiteSpace(request.Password) || request.Password.Length < 6)
            return BadRequest(new { error = "Hasło musi mieć co najmniej 6 znaków" });

        var lowerName = displayName.ToLower();
        if (await db.Users.AnyAsync(u => u.DisplayName.ToLower() == lowerName, ct))
            return Conflict(new { error = "Ten pseudonim jest już zajęty" });

        string? email = null;
        if (!string.IsNullOrWhiteSpace(request.Email))
        {
            email = request.Email.Trim().ToLowerInvariant();
            if (!email.Contains('@') || email.Length > 128)
                return BadRequest(new { error = "Nieprawidłowy format adresu e-mail" });

            if (await db.Users.AnyAsync(u => u.Email == email, ct))
                return Conflict(new { error = "Ten adres e-mail jest już powiązany z kontem" });
        }

        var user = new UserAccount
        {
            Id = Guid.NewGuid(),
            DisplayName = displayName,
            Email = email,
            CreatedAt = DateTimeOffset.UtcNow
        };
        user.PasswordHash = passwords.HashPassword(user, request.Password);

        db.Users.Add(user);
        await db.SaveChangesAsync(ct);

        await AuthSession.SignInAsync(HttpContext, user);
        return Ok(AccountService.ToDto(user));
    }

    [HttpPost("login/password")]
    public async Task<IActionResult> LoginPassword([FromBody] LoginPasswordRequest request, CancellationToken ct)
    {
        var login = request.Login?.Trim() ?? "";
        if (string.IsNullOrWhiteSpace(login) || string.IsNullOrWhiteSpace(request.Password))
            return BadRequest(new { error = "Podaj login oraz hasło" });

        var lowerLogin = login.ToLower();
        var user = await db.Users
            .Include(u => u.Passkeys)
            .FirstOrDefaultAsync(u =>
                (u.Email != null && u.Email.ToLower() == lowerLogin) ||
                u.DisplayName.ToLower() == lowerLogin, ct);

        if (user == null || !passwords.VerifyPassword(user, request.Password))
            return Unauthorized(new { error = "Nieprawidłowy login lub hasło" });

        await AuthSession.SignInAsync(HttpContext, user);
        return Ok(AccountService.ToDto(user));
    }

    [HttpPost("google")]
    public async Task<IActionResult> Google([FromBody] GoogleSessionRequest request, CancellationToken ct)
    {
        var result = await googleLogin.CompleteAsync(request, AuthSession.CurrentUserId(User), ct);
        switch (result.Status)
        {
            case GoogleLinkStatus.Conflict:
                return Conflict(new { error = "To konto Google jest już powiązane z innym profilem" });
            case GoogleLinkStatus.InvalidToken:
                return Unauthorized(new { error = "Nie udało się zweryfikować konta Google" });
            case GoogleLinkStatus.Created:
            case GoogleLinkStatus.SignedIn:
            case GoogleLinkStatus.Linked:
                if (result.User == null)
                    return Unauthorized(new { error = "Nie udało się zalogować przez Google" });
                await AuthSession.SignInAsync(HttpContext, result.User);
                return Ok(AccountService.ToDto(result.User));
            default:
                return Unauthorized(new { error = "Nie udało się zalogować przez Google" });
        }
    }
    [HttpPost("register/options")]
    public async Task<IActionResult> RegisterOptions([FromBody] DisplayNameRequest request, CancellationToken ct)
    {
        if (AuthSession.CurrentUserId(User) != null)
            return Conflict(new { error = "already_signed_in" });

        try
        {
            var result = await passkeys.BeginRegistrationAsync(request.DisplayName, null, ct);
            return Ok(new { result.RequestId, options = result.Creation });
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Failed to begin passkey registration");
            return BadRequest(new { error = UserFriendlyErrorMessage(ex) });
        }
    }

    [HttpPost("register")]
    public async Task<IActionResult> Register([FromBody] AttestationRequest request, CancellationToken ct)
    {
        try
        {
            var user = await passkeys.FinishRegistrationAsync(request.RequestId, request.Attestation, ct);
            await AuthSession.SignInAsync(HttpContext, user);
            return Ok(AccountService.ToDto(user));
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Failed to complete passkey registration");
            return BadRequest(new { error = UserFriendlyErrorMessage(ex) });
        }
    }

    [HttpPost("login/options")]
    public IActionResult LoginOptions()
    {
        var result = passkeys.BeginLogin();
        return Ok(new { result.RequestId, options = result.Assertion });
    }

    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] AssertionRequest request, CancellationToken ct)
    {
        try
        {
            var user = await passkeys.FinishLoginAsync(request.RequestId, request.Assertion, ct);
            await AuthSession.SignInAsync(HttpContext, user);
            return Ok(AccountService.ToDto(user));
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Failed to complete passkey login");
            return BadRequest(new { error = UserFriendlyErrorMessage(ex) });
        }
    }

    [Authorize]
    [HttpPost("passkeys/options")]
    public async Task<IActionResult> AddPasskeyOptions(CancellationToken ct)
    {
        var userId = AuthSession.CurrentUserId(User);
        if (userId == null)
            return Unauthorized();

        try
        {
            var result = await passkeys.BeginRegistrationAsync("", userId, ct);
            return Ok(new { result.RequestId, options = result.Creation });
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Failed to begin passkey addition for user {UserId}", userId);
            return BadRequest(new { error = UserFriendlyErrorMessage(ex) });
        }
    }

    [Authorize]
    [HttpPost("passkeys")]
    public async Task<IActionResult> AddPasskey([FromBody] AttestationRequest request, CancellationToken ct)
    {
        var userId = AuthSession.CurrentUserId(User);
        try
        {
            var user = await passkeys.FinishRegistrationAsync(request.RequestId, request.Attestation, ct);
            return Ok(AccountService.ToDto(user));
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Failed to finish passkey addition for user {UserId}", userId);
            return BadRequest(new { error = UserFriendlyErrorMessage(ex) });
        }
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);

        // Explicitly clear tysiac_auth for all cookie variants (Lax, None, Partitioned)
        // so that browsers (especially Firefox with Total Cookie Protection / CHIPS)
        // clear the cookie regardless of which partition jar it resides in.
        Response.Cookies.Delete("tysiac_auth", new CookieOptions { Path = "/", SameSite = SameSiteMode.Lax, HttpOnly = true });
        Response.Cookies.Delete("tysiac_auth", new CookieOptions { Path = "/", SameSite = SameSiteMode.None, Secure = true, HttpOnly = true });
        var partOpt = new CookieOptions { Path = "/", SameSite = SameSiteMode.None, Secure = true, HttpOnly = true };
        partOpt.Extensions.Add("Partitioned");
        Response.Cookies.Delete("tysiac_auth", partOpt);

        Response.Headers.CacheControl = "no-store, no-cache, must-revalidate, max-age=0";
        Response.Headers.Pragma = "no-cache";
        Response.Headers.Append("Clear-Site-Data", "\"cache\"");

        return Ok();
    }

    [HttpPost("discord")]
    public async Task<IActionResult> Discord([FromBody] DiscordSessionRequest request, CancellationToken ct)
    {
        var result = await discordLogin.CompleteAsync(request.AccessToken, AuthSession.CurrentUserId(User), ct);
        switch (result.Status)
        {
            case DiscordLinkStatus.Conflict:
                return Conflict(new { error = "discord_already_linked" });
            case DiscordLinkStatus.InvalidToken:
                return Unauthorized(new { error = "discord_token_invalid" });
            case DiscordLinkStatus.Created:
            case DiscordLinkStatus.SignedIn:
            case DiscordLinkStatus.Linked:
                if (result.User == null)
                    return Unauthorized(new { error = "discord_token_invalid" });
                await AuthSession.SignInAsync(HttpContext, result.User);
                return Ok(AccountService.ToDto(result.User));
            default:
                return Unauthorized(new { error = "discord_token_invalid" });
        }
    }

    private static string UserFriendlyErrorMessage(Exception ex)
    {
        if (ex is PasskeyException pe)
            return pe.Message;
        if (ex is Fido2VerificationException fe)
            return fe.Message;
        if (ex is DbUpdateException)
            return "Ten klucz jest już przypisany do innego konta";
        if (ex is CryptographicException)
            return "Błąd weryfikacji kryptograficznej klucza";
        if (!string.IsNullOrWhiteSpace(ex.Message))
            return ex.Message;
        return "Nie udało się ukończyć operacji z kluczem dostępu";
    }

    public sealed class DisplayNameRequest
    {
        public string DisplayName { get; set; } = "";
    }

    public sealed class AttestationRequest
    {
        public string RequestId { get; set; } = "";
        public AuthenticatorAttestationRawResponse Attestation { get; set; } = null!;
    }

    public sealed class AssertionRequest
    {
        public string RequestId { get; set; } = "";
        public AuthenticatorAssertionRawResponse Assertion { get; set; } = null!;
    }

    public sealed class RegisterPasswordRequest
    {
        public string DisplayName { get; set; } = "";
        public string Password { get; set; } = "";
        public string? Email { get; set; }
    }

    public sealed class LoginPasswordRequest
    {
        public string Login { get; set; } = "";
        public string Password { get; set; } = "";
    }

    public sealed class DiscordSessionRequest
    {
        public string AccessToken { get; set; } = "";
    }
}

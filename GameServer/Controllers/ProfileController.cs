using GameServer.Services;
using GameServer.Services.Auth;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace GameServer.Controllers;

[ApiController]
[Route("api")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class ProfileController(AccountService accounts, PasswordService passwords, MatchHistoryService matches) : ControllerBase
{
    [Authorize]
    [HttpGet("me")]
    public async Task<IActionResult> Me(CancellationToken ct)
    {
        var userId = AuthSession.CurrentUserId(User);
        if (userId == null)
            return Unauthorized();
        var profile = await accounts.GetProfileAsync(userId.Value, ct);
        return profile == null ? Unauthorized() : Ok(profile);
    }

    [Authorize]
    [HttpPatch("me")]
    public async Task<IActionResult> UpdateMe([FromBody] UpdateProfileRequest request, CancellationToken ct)
    {
        var userId = AuthSession.CurrentUserId(User);
        if (userId == null)
            return Unauthorized();
        var user = await accounts.FindAsync(userId.Value, ct);
        if (user == null)
            return Unauthorized();

        if (!string.IsNullOrWhiteSpace(request.DisplayName))
        {
            var trimmedName = request.DisplayName.Trim();
            if (!NicknameRules.IsValid(trimmedName))
                return BadRequest(new { error = "Nieprawidłowy pseudonim" });

            var updated = await accounts.UpdateDisplayNameAsync(user, trimmedName, ct);
            if (!updated && user.DisplayName != trimmedName)
                return Conflict(new { error = "Pseudonim jest już zajęty" });
        }

        if (request.Email != null)
        {
            var updatedEmail = await accounts.UpdateEmailAsync(user, request.Email, ct);
            if (!updatedEmail)
                return BadRequest(new { error = "Nieprawidłowy lub zajęty adres e-mail" });
        }

        if (request.ClearAvatar == true)
        {
            await accounts.UpdateAvatarAsync(user, null, ct);
        }
        else if (request.Avatar != null)
        {
            await accounts.UpdateAvatarAsync(user, request.Avatar, ct);
        }

        await AuthSession.SignInAsync(HttpContext, user);
        var profile = await accounts.GetProfileAsync(user.Id, ct);
        return Ok(profile);
    }

    [Authorize]
    [HttpPost("me/password")]
    public async Task<IActionResult> SetPassword([FromBody] SetPasswordRequest request, CancellationToken ct)
    {
        var userId = AuthSession.CurrentUserId(User);
        if (userId == null)
            return Unauthorized();
        var user = await accounts.FindAsync(userId.Value, ct);
        if (user == null)
            return Unauthorized();

        if (!string.IsNullOrEmpty(user.PasswordHash))
        {
            if (string.IsNullOrWhiteSpace(request.CurrentPassword) || !passwords.VerifyPassword(user, request.CurrentPassword))
                return BadRequest(new { error = "Aktualne hasło jest nieprawidłowe" });
        }

        if (string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 6)
            return BadRequest(new { error = "Nowe hasło musi mieć co najmniej 6 znaków" });

        await accounts.SetPasswordAsync(user, request.NewPassword, passwords, ct);
        var profile = await accounts.GetProfileAsync(user.Id, ct);
        return Ok(profile);
    }

    [Authorize]
    [HttpGet("me/matches")]
    public async Task<IActionResult> MyMatches(CancellationToken ct)
    {
        var userId = AuthSession.CurrentUserId(User);
        if (userId == null)
            return Unauthorized();
        return Ok(await matches.GetMatchesAsync(userId.Value, ct));
    }

    [Authorize]
    [HttpDelete("me/avatar")]
    public async Task<IActionResult> DeleteAvatar(CancellationToken ct)
    {
        var userId = AuthSession.CurrentUserId(User);
        if (userId == null)
            return Unauthorized();
        var user = await accounts.FindAsync(userId.Value, ct);
        if (user == null)
            return Unauthorized();

        await accounts.UpdateAvatarAsync(user, null, ct);
        await AuthSession.SignInAsync(HttpContext, user);
        var profile = await accounts.GetProfileAsync(user.Id, ct);
        return Ok(profile);
    }

    [Authorize]
    [HttpDelete("me")]
    public async Task<IActionResult> DeleteAccount(CancellationToken ct)
    {
        var userId = AuthSession.CurrentUserId(User);
        if (userId == null)
            return Unauthorized();
        var user = await accounts.FindAsync(userId.Value, ct);
        if (user == null)
            return Unauthorized();

        await accounts.DeleteAccountAsync(user, ct);

        await HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        Response.Cookies.Delete("tysiac_auth", new CookieOptions { Path = "/", SameSite = SameSiteMode.Lax, HttpOnly = true });
        Response.Cookies.Delete("tysiac_auth", new CookieOptions { Path = "/", SameSite = SameSiteMode.None, Secure = true, HttpOnly = true });
        var partOpt = new CookieOptions { Path = "/", SameSite = SameSiteMode.None, Secure = true, HttpOnly = true };
        partOpt.Extensions.Add("Partitioned");
        Response.Cookies.Delete("tysiac_auth", partOpt);

        Response.Headers.CacheControl = "no-store, no-cache, must-revalidate, max-age=0";
        Response.Headers.Pragma = "no-cache";

        return Ok(new { success = true });
    }

    [HttpGet("ranking")]
    public async Task<IActionResult> Ranking(CancellationToken ct) =>
        Ok(await matches.GetRankingAsync(ct));

    public sealed class UpdateProfileRequest
    {
        public string? DisplayName { get; set; }
        public string? Email { get; set; }
        public string? Avatar { get; set; }
        public bool? ClearAvatar { get; set; }
    }

    public sealed class SetPasswordRequest
    {
        public string? CurrentPassword { get; set; }
        public string NewPassword { get; set; } = "";
    }
}

using Fido2NetLib;
using Fido2NetLib.Exceptions;
using GameServer.Services.Auth;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace GameServer.Controllers;

[ApiController]
[Route("api/auth")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class AuthController(PasskeyService passkeys, DiscordLogin discordLogin) : ControllerBase
{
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
        catch (Exception ex) when (IsPasskeyFailure(ex))
        {
            return BadRequest(new { error = ex.Message });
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
        catch (Exception ex) when (IsPasskeyFailure(ex))
        {
            return BadRequest(new { error = ex.Message });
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
        catch (Exception ex) when (IsPasskeyFailure(ex))
        {
            return BadRequest(new { error = ex.Message });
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
        catch (Exception ex) when (IsPasskeyFailure(ex))
        {
            return BadRequest(new { error = ex.Message });
        }
    }

    [Authorize]
    [HttpPost("passkeys")]
    public async Task<IActionResult> AddPasskey([FromBody] AttestationRequest request, CancellationToken ct)
    {
        try
        {
            var user = await passkeys.FinishRegistrationAsync(request.RequestId, request.Attestation, ct);
            return Ok(AccountService.ToDto(user));
        }
        catch (Exception ex) when (IsPasskeyFailure(ex))
        {
            return BadRequest(new { error = ex.Message });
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

    private static bool IsPasskeyFailure(Exception ex) =>
        ex is PasskeyException or Fido2VerificationException;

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

    public sealed class DiscordSessionRequest
    {
        public string AccessToken { get; set; } = "";
    }
}

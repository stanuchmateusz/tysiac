using GameServer.Services;
using GameServer.Services.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace GameServer.Controllers;

[ApiController]
[Route("api")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public class ProfileController(AccountService accounts, MatchHistoryService matches) : ControllerBase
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
        if (!NicknameRules.IsValid(request.DisplayName))
            return BadRequest(new { error = "Nieprawidłowy pseudonim" });

        await accounts.UpdateDisplayNameAsync(user, request.DisplayName, ct);
        await AuthSession.SignInAsync(HttpContext, user);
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

    [HttpGet("ranking")]
    public async Task<IActionResult> Ranking(CancellationToken ct) =>
        Ok(await matches.GetRankingAsync(ct));

    public sealed class UpdateProfileRequest
    {
        public string DisplayName { get; set; } = "";
    }
}

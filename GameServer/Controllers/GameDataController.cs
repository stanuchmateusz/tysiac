using GameServer.Services;
using Microsoft.AspNetCore.Mvc;

namespace GameServer.Controllers;

[Route("api/[controller]")]
[ApiController]
public class GameDataController(SkinCodesService skinCodes) : ControllerBase
{
    [HttpGet]
    [Route("skins")]
    public IActionResult GetSkinCatalog()
    {
        var skins = new List<object>
        {
            new { id = "default", locked = false }
        };

        foreach (var skinId in skinCodes.LockedSkinIds.OrderBy(id => id, StringComparer.OrdinalIgnoreCase))
        {
            skins.Add(new { id = skinId, locked = true });
        }

        return Ok(new { skins });
    }

    [HttpPost]
    [Route("skins/unlock")]
    public IActionResult UnlockSkin([FromBody] UnlockSkinRequest request)
    {
        var skinId = skinCodes.TryUnlock(request.Code);
        if (skinId is null)
            return NotFound(new { error = "Invalid code" });

        return Ok(new { skinId });
    }

    [HttpPost]
    [Route("skins/resolve")]
    public IActionResult ResolveSkins([FromBody] ResolveSkinsRequest request)
    {
        var unlocked = skinCodes.Resolve(request.Codes);
        return Ok(new { unlocked });
    }

    public sealed class UnlockSkinRequest
    {
        public string? Code { get; set; }
    }

    public sealed class ResolveSkinsRequest
    {
        public string[]? Codes { get; set; }
    }
}

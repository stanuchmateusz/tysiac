using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Mvc;

namespace GameServer.Controllers;

[ApiController]
[Route("api")]
public class DiscordAuthController : ControllerBase
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IConfiguration _configuration;

    public DiscordAuthController(IHttpClientFactory httpClientFactory, IConfiguration configuration)
    {
        _httpClientFactory = httpClientFactory;
        _configuration = configuration;
    }

    [HttpPost("token")]
    public async Task<IActionResult> ExchangeToken([FromBody] DiscordTokenRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Code))
        {
            return BadRequest(new { error = "missing_code" });
        }

        var clientId = _configuration["DISCORD_CLIENT_ID"];
        var clientSecret = _configuration["DISCORD_CLIENT_SECRET"];
        if (string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(clientSecret))
        {
            return StatusCode(StatusCodes.Status500InternalServerError, new { error = "discord_client_not_configured" });
        }

        var redirectUri = _configuration["DISCORD_REDIRECT_URI"] ?? request.RedirectUri;

        var form = new Dictionary<string, string>
        {
            ["client_id"] = clientId,
            ["client_secret"] = clientSecret,
            ["grant_type"] = "authorization_code",
            ["code"] = request.Code
        };

        if (!string.IsNullOrWhiteSpace(redirectUri))
        {
            form["redirect_uri"] = redirectUri;
        }

        var client = _httpClientFactory.CreateClient();
        using var response = await client.PostAsync("https://discord.com/api/oauth2/token", new FormUrlEncodedContent(form));
        var responseBody = await response.Content.ReadAsStringAsync();

        if (!response.IsSuccessStatusCode)
        {
            return StatusCode((int)response.StatusCode, new { error = "discord_token_exchange_failed", details = responseBody });
        }

        var token = JsonSerializer.Deserialize<DiscordTokenResponse>(responseBody, new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        });

        if (token == null || string.IsNullOrWhiteSpace(token.AccessToken))
        {
            return StatusCode(StatusCodes.Status502BadGateway, new { error = "discord_token_invalid" });
        }

        return Ok(token);
    }

    public sealed class DiscordTokenRequest
    {
        public string Code { get; set; } = string.Empty;
        public string? RedirectUri { get; set; }
    }

    public sealed class DiscordTokenResponse
    {
        [JsonPropertyName("access_token")]
        public string AccessToken { get; set; } = string.Empty;
        [JsonPropertyName("expires_in")]
        public int ExpiresIn { get; set; }
        [JsonPropertyName("token_type")]
        public string TokenType { get; set; } = "Bearer";
        [JsonPropertyName("scope")]
        public string Scope { get; set; } = string.Empty;
    }
}

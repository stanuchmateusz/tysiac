using Fido2NetLib.Serialization;
using GameServer;
using GameServer.Data;
using GameServer.Models;
using GameServer.Services;
using GameServer.Services.Auth;
using GameServer.Services.Bot;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Serilog;

var builder = WebApplication.CreateBuilder(args);

builder.Logging.ClearProviders(); // Clear default logging providers
builder.Host.UseSerilog((context, configuration) =>
    configuration.ReadFrom.Configuration(context.Configuration));

builder.Services.AddSignalR(options =>
{
    options.MaximumReceiveMessageSize = 10 * 1024 * 1024;
});
builder.Services.AddHttpClient();
var corsOrigins = builder.Configuration.GetSection("Cors:Origins").Get<string[]>();

builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowFrontend", policy =>
    {
        policy.WithOrigins(corsOrigins ?? [])
        .AllowAnyHeader()
        .AllowAnyMethod()
        .AllowCredentials();
    });
});
var connectionString = builder.Configuration.GetConnectionString("Default");
if (string.IsNullOrWhiteSpace(connectionString))
    throw new InvalidOperationException("ConnectionStrings:Default is required");

builder.Services.AddDbContext<AppDbContext>(options => options.UseNpgsql(connectionString));
builder.Services.AddMemoryCache();

var keysDir = builder.Configuration["DATA_PROTECTION_DIR"];
if (!string.IsNullOrWhiteSpace(keysDir))
{
    Directory.CreateDirectory(keysDir);
    builder.Services.AddDataProtection()
        .PersistKeysToFileSystem(new DirectoryInfo(keysDir))
        .SetApplicationName("tysiac");
}

var crossSite = string.Equals(builder.Configuration["AUTH_CROSS_SITE"], "true", StringComparison.OrdinalIgnoreCase);
builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(options =>
    {
        options.Cookie.Name = "tysiac_auth";
        options.Cookie.HttpOnly = true;
        options.Cookie.Path = "/";
        options.SlidingExpiration = true;
        options.ExpireTimeSpan = TimeSpan.FromDays(30);
        options.Events.OnRedirectToLogin = context =>
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return Task.CompletedTask;
        };
        options.Events.OnRedirectToAccessDenied = context =>
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            return Task.CompletedTask;
        };
        if (crossSite)
        {
            options.Cookie.SameSite = SameSiteMode.None;
            options.Cookie.SecurePolicy = CookieSecurePolicy.Always;
            options.Cookie.Extensions.Add("Partitioned");
        }
        else
        {
            options.Cookie.SameSite = SameSiteMode.Lax;
            options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
        }
    });
builder.Services.AddAuthorization();
builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton<WebAuthnFactory>();
builder.Services.Configure<ApiBehaviorOptions>(options =>
{
    options.InvalidModelStateResponseFactory = context =>
    {
        var message = string.Join(" ", context.ModelState.Values
            .SelectMany(entry => entry.Errors)
            .Select(error => string.IsNullOrWhiteSpace(error.ErrorMessage) ? error.Exception?.Message : error.ErrorMessage)
            .Where(text => !string.IsNullOrWhiteSpace(text)));
        return new BadRequestObjectResult(new { error = string.IsNullOrWhiteSpace(message) ? "Nieprawidłowe żądanie" : message });
    };
});

builder.Services.AddControllers().AddJsonOptions(options =>
{
    options.JsonSerializerOptions.TypeInfoResolverChain.Insert(0, FidoModelSerializerContext.Default);
});
// builder.Services.AddSingleton<IGameManager,GameManager>();
builder.Services.AddSingleton<GameTrajectoryLogger>();
builder.Services.AddSingleton<ReplayLogReader>();
builder.Services.AddSingleton<TableStore>();
builder.Services.AddSingleton(sp => new NeuralBotPolicy(sp.GetRequiredService<IConfiguration>()));
builder.Services.AddSingleton<GameManager>();
builder.Services.AddSingleton<LobbyManager>();
builder.Services.AddSingleton<AdminAuthService>();
builder.Services.AddSingleton<SkinCodesService>();
builder.Services.AddSingleton<DiscordLobbyBridge>();
builder.Services.AddSingleton<PasswordService>();
builder.Services.AddScoped<AccountService>();
builder.Services.AddScoped<PasskeyService>();
builder.Services.AddScoped<DiscordAccountLinker>();
builder.Services.AddScoped<DiscordLogin>();
builder.Services.AddHttpClient<DiscordUserClient>();
builder.Services.AddScoped<GoogleAccountLinker>();
builder.Services.AddScoped<GoogleLogin>();
builder.Services.AddHttpClient<GoogleUserClient>();
builder.Services.AddSingleton<MatchHistoryService>();
builder.Services.AddHostedService<DiscordBotService>();

var app = builder.Build();

await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    await db.Database.MigrateAsync();
}

var forwardedHeadersOptions = new ForwardedHeadersOptions
{
    ForwardedHeaders = Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedFor
                     | Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedProto
                     | Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedHost
};
forwardedHeadersOptions.KnownIPNetworks.Clear();
forwardedHeadersOptions.KnownProxies.Clear();
app.UseForwardedHeaders(forwardedHeadersOptions);

app.UseCors("AllowFrontend");
app.UseAuthentication();
app.UseAuthorization();
app.MapHub<GameHub>("/gameHub");
app.MapControllers();

await app.RunAsync();
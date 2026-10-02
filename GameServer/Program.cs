using GameServer;
using GameServer.Models;
using GameServer.Services;
using GameServer.Services.Bot;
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
builder.Services.AddControllers();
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
builder.Services.AddHostedService<DiscordBotService>();

var app = builder.Build();

app.UseCors("AllowFrontend");
app.MapHub<GameHub>("/gameHub");
app.MapControllers();

await app.RunAsync();
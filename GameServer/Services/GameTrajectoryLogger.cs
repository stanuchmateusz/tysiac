using System.Text.Json;
using System.Text.Json.Serialization;
using Serilog;

namespace GameServer.Services;

/// <summary>
/// Appends structured game events as JSONL for future ML / imitation learning.
/// Disabled unless GAME_LOG_ENABLED=true. Files land in GAME_LOG_DIR (default ./game-logs).
/// </summary>
public sealed class GameTrajectoryLogger
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        WriteIndented = false
    };

    private readonly bool _enabled;
    private readonly string _dir;
    private readonly object _gate = new();
    private readonly Dictionary<string, StreamWriter> _writers = new();

    public GameTrajectoryLogger(IConfiguration configuration)
    {
        _enabled = ParseEnabled(configuration["GAME_LOG_ENABLED"]);
        _dir = string.IsNullOrWhiteSpace(configuration["GAME_LOG_DIR"])
            ? Path.Combine(AppContext.BaseDirectory, "game-logs")
            : configuration["GAME_LOG_DIR"]!;

        if (_enabled)
        {
            Directory.CreateDirectory(_dir);
            Log.Information("Game trajectory logging enabled → {Dir}", _dir);
        }
        else
        {
            Log.Information("Game trajectory logging disabled (set GAME_LOG_ENABLED=true to collect ML data)");
        }
    }

    /// <summary>Always-on logger for the self-play tool, writing JSONL into <paramref name="directory"/>.</summary>
    public GameTrajectoryLogger(string directory)
    {
        _enabled = true;
        _dir = directory;
        Directory.CreateDirectory(_dir);
    }

    public bool Enabled => _enabled;

    public string LogDirectory => _dir;

    public void Append(object payload)
    {
        if (!_enabled) return;

        try
        {
            var line = JsonSerializer.Serialize(payload, JsonOptions);
            var path = Path.Combine(_dir, $"{DateTime.UtcNow:yyyy-MM-dd}.jsonl");
            lock (_gate)
            {
                if (!_writers.TryGetValue(path, out var writer))
                {
                    writer = new StreamWriter(new FileStream(path, FileMode.Append, FileAccess.Write, FileShare.ReadWrite))
                    {
                        AutoFlush = true
                    };
                    _writers[path] = writer;
                }
                writer.WriteLine(line);
            }
        }
        catch (Exception ex)
        {
            Log.Warning(ex, "Failed to append game trajectory event");
        }
    }

    private static bool ParseEnabled(string? raw) =>
        string.Equals(raw, "1", StringComparison.OrdinalIgnoreCase)
        || string.Equals(raw, "true", StringComparison.OrdinalIgnoreCase)
        || string.Equals(raw, "yes", StringComparison.OrdinalIgnoreCase);
}

using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using GameServer.Models.Context;
using Serilog;

namespace GameServer.Services;

/// <summary>
/// One JSON checkpoint per active room so a process restart can resume the table.
/// </summary>
public sealed class TableStore
{
    public static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        Converters = { new JsonStringEnumConverter() }
    };

    private readonly string _dir;
    private readonly object _gate = new();

    public TableStore(IConfiguration configuration)
    {
        _dir = string.IsNullOrWhiteSpace(configuration["GAME_STATE_DIR"])
            ? Path.Combine(AppContext.BaseDirectory, "game-state")
            : configuration["GAME_STATE_DIR"]!;
        Directory.CreateDirectory(_dir);
        Log.Information("Table checkpoints → {Dir}", _dir);
    }

    public void Save(PersistedTable table)
    {
        var path = PathFor(table.RoomCode);
        var json = JsonSerializer.Serialize(table, JsonOptions);
        lock (_gate)
        {
            var tmp = path + ".tmp";
            File.WriteAllText(tmp, json);
            File.Move(tmp, path, overwrite: true);
        }
    }

    public void Delete(string roomCode)
    {
        var path = PathFor(roomCode);
        lock (_gate)
        {
            if (File.Exists(path))
                File.Delete(path);
        }
    }

    public IEnumerable<PersistedTable> LoadAll()
    {
        if (!Directory.Exists(_dir))
            yield break;

        foreach (var path in Directory.GetFiles(_dir, "*.json"))
        {
            PersistedTable? table;
            try
            {
                table = JsonSerializer.Deserialize<PersistedTable>(File.ReadAllText(path), JsonOptions);
            }
            catch (Exception ex)
            {
                Log.Warning(ex, "Skipping unreadable table checkpoint {Path}", path);
                continue;
            }

            if (table == null || string.IsNullOrWhiteSpace(table.RoomCode))
                continue;
            yield return table;
        }
    }

    private string PathFor(string roomCode)
    {
        var safe = Regex.Replace(roomCode, "[^a-zA-Z0-9]", "");
        if (string.IsNullOrEmpty(safe))
            safe = "room";
        return Path.Combine(_dir, safe + ".json");
    }
}

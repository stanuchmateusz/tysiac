using GameServer.Models.Enums;
using Serilog;

namespace GameServer.Services.Bot;

/// <summary>
/// Picks bot actions with a trained <see cref="NeuralBotModel"/>.
/// Enabled with AI_MODEL_ENABLED=true. Prefer per-mode files
/// (<c>AI_MODEL_PATH_SIADANY</c> / <c>AI_MODEL_PATH_STANDARD</c>); <c>AI_MODEL_PATH</c> is a legacy shared fallback
/// used only when no per-mode model is loaded. AI_MODEL_PHASES limits which phases it handles.
/// When disabled or the model cannot decide, <see cref="AiService"/> falls back to the heuristic bot.
/// </summary>
public sealed class NeuralBotPolicy
{
    private readonly NeuralBotModel? _fallback;
    private readonly Dictionary<string, NeuralBotModel> _byMode = new(StringComparer.OrdinalIgnoreCase);
    private readonly HashSet<GamePhase> _phases;

    public NeuralBotPolicy(IConfiguration configuration)
    {
        _phases = ParsePhases(configuration["AI_MODEL_PHASES"]);

        if (!IsTrue(configuration["AI_MODEL_ENABLED"]))
        {
            Log.Information("Neural bot disabled (set AI_MODEL_ENABLED=true to use a trained model)");
            _fallback = null;
            return;
        }

        var siadanyPath = configuration["AI_MODEL_PATH_SIADANY"];
        var standardPath = configuration["AI_MODEL_PATH_STANDARD"];
        var sharedPath = configuration["AI_MODEL_PATH"];
        if (string.IsNullOrWhiteSpace(sharedPath)
            && string.IsNullOrWhiteSpace(siadanyPath)
            && string.IsNullOrWhiteSpace(standardPath))
        {
            sharedPath = Path.Combine(AppContext.BaseDirectory, "ai-models", "bot.json");
        }

        AddMode("Siadany", siadanyPath);
        AddMode("Standard", standardPath);
        // Shared file is only for old single-model deploys. Never use a Siadany net on Standard seats.
        _fallback = _byMode.Count == 0 ? TryLoad(sharedPath, "shared") : null;

        if (_fallback == null && _byMode.Count == 0)
            Log.Error("Neural bot enabled but no model file could be loaded; using heuristic bots");
        else
            Log.Information("Neural bot phases: {Phases}; modes: {Modes}",
                _phases, _byMode.Count == 0 ? "shared" : string.Join(",", _byMode.Keys));
    }

    public NeuralBotPolicy(NeuralBotModel model, IEnumerable<GamePhase>? phases = null)
    {
        _fallback = model;
        _phases = phases?.ToHashSet() ?? ParsePhases(null);
    }

    public bool Handles(GamePhase phase, string? gameMode = null) =>
        Resolve(gameMode) != null && _phases.Contains(phase);

    /// <summary>Returns the highest scoring legal action string, or null if there is nothing to choose.</summary>
    public string? ChooseAction(BotObservation obs)
    {
        var model = Resolve(obs.GameMode);
        if (model == null || obs.LegalActions.Count == 0)
            return null;

        var logits = model.Forward(BotEncoding.Encode(obs));
        string? best = null;
        var bestScore = float.NegativeInfinity;
        foreach (var action in obs.LegalActions)
        {
            var idx = BotEncoding.ActionIndex(action, obs);
            if (idx < 0 || logits[idx] <= bestScore) continue;
            bestScore = logits[idx];
            best = action;
        }
        return best;
    }

    private NeuralBotModel? Resolve(string? gameMode)
    {
        if (!string.IsNullOrWhiteSpace(gameMode) && _byMode.TryGetValue(gameMode, out var specific))
            return specific;
        return _byMode.Count == 0 ? _fallback : null;
    }

    private void AddMode(string mode, string? path)
    {
        var model = TryLoad(path, mode);
        if (model != null)
            _byMode[mode] = model;
    }

    private static NeuralBotModel? TryLoad(string? path, string label)
    {
        if (string.IsNullOrWhiteSpace(path))
            return null;

        try
        {
            var model = NeuralBotModel.Load(path);
            Log.Information("Neural bot loaded ({Label}): {Model} from {Path}", label, model.Description, path);
            return model;
        }
        catch (Exception ex)
        {
            Log.Error(ex, "Failed to load neural bot ({Label}) from {Path}", label, path);
            return null;
        }
    }

    private static HashSet<GamePhase> ParsePhases(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw))
            return [GamePhase.Auction, GamePhase.IncreaseBet, GamePhase.CardDistribution, GamePhase.Playing];

        return raw.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(p => Enum.TryParse<GamePhase>(p, true, out var phase)
                ? phase
                : throw new ArgumentException($"Unknown phase '{p}' in AI_MODEL_PHASES"))
            .ToHashSet();
    }

    private static bool IsTrue(string? raw) =>
        string.Equals(raw, "1", StringComparison.OrdinalIgnoreCase)
        || string.Equals(raw, "true", StringComparison.OrdinalIgnoreCase)
        || string.Equals(raw, "yes", StringComparison.OrdinalIgnoreCase);
}

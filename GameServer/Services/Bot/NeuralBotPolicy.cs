using GameServer.Models.Enums;
using Serilog;

namespace GameServer.Services.Bot;

/// <summary>
/// Picks bot actions with a trained <see cref="NeuralBotModel"/>.
/// Enabled with AI_MODEL_ENABLED=true; model file from AI_MODEL_PATH; AI_MODEL_PHASES limits which phases it handles.
/// When disabled or the model cannot decide, <see cref="AiService"/> falls back to the heuristic bot.
/// </summary>
public sealed class NeuralBotPolicy
{
    private readonly NeuralBotModel? _model;
    private readonly HashSet<GamePhase> _phases;

    public NeuralBotPolicy(IConfiguration configuration)
    {
        _phases = ParsePhases(configuration["AI_MODEL_PHASES"]);

        if (!IsTrue(configuration["AI_MODEL_ENABLED"]))
        {
            Log.Information("Neural bot disabled (set AI_MODEL_ENABLED=true to use a trained model)");
            return;
        }

        var path = string.IsNullOrWhiteSpace(configuration["AI_MODEL_PATH"])
            ? Path.Combine(AppContext.BaseDirectory, "ai-models", "bot.json")
            : configuration["AI_MODEL_PATH"]!;

        try
        {
            _model = NeuralBotModel.Load(path);
            Log.Information("Neural bot loaded: {Model}, phases: {Phases}", _model.Description, _phases);
        }
        catch (Exception ex)
        {
            Log.Error(ex, "Failed to load neural bot model from {Path}; using heuristic bots", path);
        }
    }

    public NeuralBotPolicy(NeuralBotModel model, IEnumerable<GamePhase>? phases = null)
    {
        _model = model;
        _phases = phases?.ToHashSet() ?? ParsePhases(null);
    }

    public bool Handles(GamePhase phase) => _model != null && _phases.Contains(phase);

    /// <summary>Returns the highest scoring legal action string, or null if there is nothing to choose.</summary>
    public string? ChooseAction(BotObservation obs)
    {
        if (_model == null || obs.LegalActions.Count == 0)
            return null;

        var logits = _model.Forward(BotEncoding.Encode(obs));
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

using GameServer.Models.Enums;
using GameServer.Models.impl;
using GameServer.Services.Bot;

namespace GameServer.Services.SelfPlay;

public sealed class SelfPlayOptions
{
    /// <summary>Hidden-card samples per candidate. 0 logs the heuristic itself.</summary>
    public int Determinizations { get; init; } = 4;

    /// <summary>Legal actions scored at the root. The heuristic move is always included when it is legal.</summary>
    public int MaxCandidates { get; init; } = 6;

    /// <summary>An alternative must beat the heuristic by at least this many score points.</summary>
    public double Margin { get; init; } = 10;

    public int PlayoutSteps { get; init; } = 500;

    public HashSet<GamePhase> SearchPhases { get; init; } =
    [
        GamePhase.Auction,
        GamePhase.IncreaseBet,
        GamePhase.CardDistribution,
        GamePhase.Playing
    ];

    /// <summary>Policy that finishes hypothetical rounds. Null uses the heuristic bot. Never searches again.</summary>
    public NeuralBotPolicy? PlayoutPolicy { get; init; }

    public const int UnfinishedRoundPenalty = -1000;
}

/// <summary>
/// Picks the action with the best average team-score delta after finishing the current round.
/// Opponent hands are resampled from the acting player's information, so the label is not an oracle cheat.
/// </summary>
public static class RolloutTeacher
{
    public static string Choose(GameService game, AIPlayer actor, SelfPlayOptions options, Random rng)
    {
        var legal = game.BuildBotObservation(actor).LegalActions;
        if (legal.Count == 0)
            throw new InvalidOperationException($"No legal actions in {game.CurrentPhase}");
        if (legal.Count == 1 || options.Determinizations <= 0)
            return legal.Count == 1 ? legal[0] : AiService.SuggestAction(game, actor) ?? legal[0];

        var heuristic = AiService.SuggestAction(game, actor);
        var candidates = SelectCandidates(legal, heuristic, options.MaxCandidates, rng);
        var snapshot = game.CaptureState();
        var scores = new Dictionary<string, double>();

        game.SuspendLogging(true);
        try
        {
            foreach (var action in candidates)
            {
                double sum = 0;
                var attempts = 0;
                for (var i = 0; i < options.Determinizations; i++)
                {
                    game.RestoreState(snapshot);
                    var roundIndex = game.RoundIndex;
                    try
                    {
                        game.DeterminizeHiddenCards(actor, rng);
                        BotActions.Apply(game, actor, action);
                        PlayOutRound(game, options, roundIndex);
                        var finished = game.RoundIndex != roundIndex || game.CurrentPhase == GamePhase.GameOver;
                        sum += finished ? game.ActingTeamScoreDelta(actor) : SelfPlayOptions.UnfinishedRoundPenalty;
                        attempts++;
                    }
                    catch (Exception)
                    {
                        sum += SelfPlayOptions.UnfinishedRoundPenalty;
                        attempts++;
                    }
                }
                scores[action] = attempts == 0 ? SelfPlayOptions.UnfinishedRoundPenalty : sum / attempts;
            }
        }
        finally
        {
            game.RestoreState(snapshot);
            game.SuspendLogging(false);
        }

        return Pick(scores, heuristic, options.Margin);
    }

    private static string Pick(Dictionary<string, double> scores, string? heuristic, double margin)
    {
        var best = scores.Keys.MaxBy(a => scores[a])!;
        if (heuristic == null || !scores.TryGetValue(heuristic, out var heuristicScore) || best == heuristic)
            return best;
        return scores[best] > heuristicScore + margin ? best : heuristic;
    }

    private static List<string> SelectCandidates(List<string> legal, string? heuristic, int max, Random rng)
    {
        if (legal.Count <= max)
            return legal.ToList();

        var picked = new List<string>();
        if (heuristic != null && legal.Contains(heuristic))
            picked.Add(heuristic);
        if (legal.Contains("pass") && !picked.Contains("pass"))
            picked.Add("pass");

        var rest = legal.Where(a => !picked.Contains(a)).ToList();
        for (var n = rest.Count - 1; n > 0; n--)
        {
            var k = rng.Next(n + 1);
            (rest[n], rest[k]) = (rest[k], rest[n]);
        }
        foreach (var action in rest)
        {
            if (picked.Count >= max)
                break;
            picked.Add(action);
        }
        return picked;
    }

    private static void PlayOutRound(GameService game, SelfPlayOptions options, int roundIndex)
    {
        for (var step = 0; step < options.PlayoutSteps; step++)
        {
            if (game.CurrentPhase == GamePhase.GameOver || game.RoundIndex != roundIndex)
                return;

            if (game.CurrentPhase == GamePhase.ShowTable)
            {
                game.CurrentPhase = GamePhase.Playing;
                game.CompleteTake();
                continue;
            }

            if (game.CurrentPhase is not (GamePhase.Auction or GamePhase.IncreaseBet or GamePhase.CardDistribution or GamePhase.Playing))
                return;

            if (game.PeekCurrentPlayer() is not AIPlayer bot)
                return;

            AiService.ProcessTurn(game, bot, options.PlayoutPolicy);
        }
    }
}

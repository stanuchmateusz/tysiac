using GameServer.Models;
using GameServer.Models.Context;
using GameServer.Models.Enums;
using GameServer.Models.impl;
using GameServer.Services.Bot;

namespace GameServer.Services.SelfPlay;

public readonly record struct GameRunResult(bool Finished, string? Error);

public sealed class EvalStats
{
    public int Games { get; set; }
    public int ModelWins { get; set; }
    public int HeuristicWins { get; set; }
    public int Draws { get; set; }
    public int Failed { get; set; }
    public long ModelScore { get; set; }
    public long HeuristicScore { get; set; }
}

public static class SelfPlayRunner
{
    public const int MaxStepsPerGame = 20000;

    public static GameService CreateSiadany(string code, GameTrajectoryLogger? logger = null) =>
        Create(GameMode.Siadany, 4, code, logger);

    public static GameService Create(GameMode mode, int players, string code, GameTrajectoryLogger? logger = null)
    {
        if (mode == GameMode.Siadany && players != 4)
            throw new ArgumentException("Siadany requires 4 players");
        if (mode == GameMode.Standard && players is < 2 or > 3)
            throw new ArgumentException("Standard requires 2 or 3 players");

        var bots = Enumerable.Range(0, players).Select(i => (IPlayer)new AIPlayer($"bot{i}")).ToList();
        var settings = new GameSettings { GameMode = mode, AllowRaise = true };
        var lobby = mode == GameMode.Siadany
            ? new LobbyContext(code, bots, [bots[0], bots[2]], [bots[1], bots[3]], settings)
            : new LobbyContext(code, bots, [], [], settings);
        return new GameService(lobby, logger);
    }

    /// <summary>
    /// Plays one Siadany game. Decisions in <see cref="SelfPlayOptions.SearchPhases"/> are chosen by the rollout teacher
    /// and logged (when a logger is attached) as source "search". Other decisions use the playout policy or the heuristic.
    /// </summary>
    public static GameRunResult PlaySearchGame(GameService game, SelfPlayOptions options, Random rng, int maxSteps = MaxStepsPerGame)
    {
        try
        {
            game.StartGame();
            for (var step = 0; step < maxSteps && game.CurrentPhase != GamePhase.GameOver; step++)
            {
                if (game.CurrentPhase == GamePhase.ShowTable)
                {
                    game.CurrentPhase = GamePhase.Playing;
                    game.CompleteTake();
                    continue;
                }

                if (game.PeekCurrentPlayer() is not AIPlayer bot)
                    return new GameRunResult(false, $"No current player in {game.CurrentPhase}");

                if (options.Determinizations > 0 && options.SearchPhases.Contains(game.CurrentPhase))
                {
                    try
                    {
                        var action = RolloutTeacher.Choose(game, bot, options, rng);
                        game.SetLogSource("search");
                        BotActions.Apply(game, bot, action);
                    }
                    catch (Exception)
                    {
                        game.SetLogSource("heuristic");
                        AiService.ProcessTurn(game, bot, options.PlayoutPolicy);
                    }
                }
                else
                {
                    game.SetLogSource("heuristic");
                    AiService.ProcessTurn(game, bot, options.PlayoutPolicy);
                }
            }

            return game.CurrentPhase == GamePhase.GameOver
                ? new GameRunResult(true, null)
                : new GameRunResult(false, "Step limit reached before the game ended");
        }
        catch (Exception ex)
        {
            return new GameRunResult(false, ex.Message);
        }
    }

    /// <summary>
    /// Model seats against heuristic seats. Even games: model is team 1 (seats 0 and 2). Odd games: the teams swap.
    /// </summary>
    public static EvalStats Evaluate(int games, NeuralBotPolicy model, GameMode mode = GameMode.Siadany, int players = 0)
    {
        if (players == 0)
            players = mode == GameMode.Siadany ? 4 : 3;

        var stats = new EvalStats { Games = games };
        for (var i = 0; i < games; i++)
        {
            var modelIsTeam1 = i % 2 == 0;
            var modelSeatIndex = mode == GameMode.Siadany ? -1 : i % players;
            var game = Create(mode, players, $"eval-{i}");
            try
            {
                game.StartGame();
                var finished = true;
                for (var step = 0; step < MaxStepsPerGame && game.CurrentPhase != GamePhase.GameOver; step++)
                {
                    if (game.CurrentPhase == GamePhase.ShowTable)
                    {
                        game.CurrentPhase = GamePhase.Playing;
                        game.CompleteTake();
                        continue;
                    }

                    if (game.PeekCurrentPlayer() is not AIPlayer bot)
                    {
                        finished = false;
                        break;
                    }

                    var seat = game.BuildBotObservation(bot).Seat;
                    var modelSeat = mode == GameMode.Siadany
                        ? (modelIsTeam1 ? seat % 2 == 0 : seat % 2 == 1)
                        : seat == modelSeatIndex;
                    AiService.ProcessTurn(game, bot, modelSeat ? model : null);
                }

                if (!finished || game.CurrentPhase != GamePhase.GameOver)
                {
                    stats.Failed++;
                    continue;
                }

                var totals = game.TeamTotals;
                int modelScore;
                int heuristicScore;
                bool modelWon;
                bool heuristicWon;
                if (mode == GameMode.Siadany)
                {
                    modelScore = modelIsTeam1 ? totals[Team.Team1] : totals[Team.Team2];
                    heuristicScore = modelIsTeam1 ? totals[Team.Team2] : totals[Team.Team1];
                    modelWon = modelScore > heuristicScore;
                    heuristicWon = heuristicScore > modelScore;
                }
                else
                {
                    var modelTeam = (Team)modelSeatIndex;
                    modelScore = totals[modelTeam];
                    var others = totals.Where(kv => kv.Key != modelTeam).Select(kv => kv.Value).ToList();
                    var bestOther = others.Count == 0 ? 0 : others.Max();
                    heuristicScore = others.Count == 0 ? 0 : (int)others.Average();
                    modelWon = modelScore > bestOther;
                    heuristicWon = bestOther > modelScore;
                }

                stats.ModelScore += modelScore;
                stats.HeuristicScore += heuristicScore;
                if (modelWon) stats.ModelWins++;
                else if (heuristicWon) stats.HeuristicWins++;
                else stats.Draws++;
            }
            catch (Exception)
            {
                stats.Failed++;
            }
        }
        return stats;
    }
}

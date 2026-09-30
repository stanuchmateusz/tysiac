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

    public static GameService CreateSiadany(string code, GameTrajectoryLogger? logger = null)
    {
        var bots = Enumerable.Range(0, 4).Select(i => (IPlayer)new AIPlayer($"bot{i}")).ToList();
        var settings = new GameSettings { GameMode = GameMode.Siadany, AllowRaise = true };
        var lobby = new LobbyContext(code, bots, [bots[0], bots[2]], [bots[1], bots[3]], settings);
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
    public static EvalStats Evaluate(int games, NeuralBotPolicy model)
    {
        var stats = new EvalStats { Games = games };
        for (var i = 0; i < games; i++)
        {
            var modelIsTeam1 = i % 2 == 0;
            var game = CreateSiadany($"eval-{i}");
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
                    var modelSeat = modelIsTeam1 ? seat % 2 == 0 : seat % 2 == 1;
                    AiService.ProcessTurn(game, bot, modelSeat ? model : null);
                }

                if (!finished || game.CurrentPhase != GamePhase.GameOver)
                {
                    stats.Failed++;
                    continue;
                }

                var totals = game.TeamTotals;
                var modelScore = modelIsTeam1 ? totals[Team.Team1] : totals[Team.Team2];
                var heuristicScore = modelIsTeam1 ? totals[Team.Team2] : totals[Team.Team1];
                stats.ModelScore += modelScore;
                stats.HeuristicScore += heuristicScore;
                if (modelScore > heuristicScore) stats.ModelWins++;
                else if (heuristicScore > modelScore) stats.HeuristicWins++;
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

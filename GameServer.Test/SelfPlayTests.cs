using GameServer.Models.Enums;
using GameServer.Models.impl;
using GameServer.Services.SelfPlay;

namespace GameServer.Test;

public class SelfPlayTests
{
    [Fact]
    public void RestoreState_RewindsABid()
    {
        var game = SelfPlayRunner.CreateSiadany("restore");
        game.StartGame();
        var before = game.DescribeState();
        var snapshot = game.CaptureState();
        var bot = Assert.IsType<AIPlayer>(game.PeekCurrentPlayer());

        game.PassBid(bot);

        Assert.NotEqual(before, game.DescribeState());
        game.RestoreState(snapshot);
        Assert.Equal(before, game.DescribeState());
    }

    [Fact]
    public void Determinize_KeepsActorHandAndTheFullDeck()
    {
        var game = SelfPlayRunner.CreateSiadany("det");
        game.StartGame();
        var actor = Assert.IsType<AIPlayer>(game.PeekCurrentPlayer());
        var ownHand = actor.Hand.Select(c => c.ShortName).OrderBy(c => c).ToList();
        var before = CardsInPlay(game.DescribeState());

        game.DeterminizeHiddenCards(actor, new Random(1));

        Assert.Equal(ownHand, actor.Hand.Select(c => c.ShortName).OrderBy(c => c));
        Assert.Equal(before, CardsInPlay(game.DescribeState()));
        Assert.Equal(24, before.Count);
    }

    [Fact]
    public void Teacher_ReturnsALegalActionAndRestoresTheGame()
    {
        var game = SelfPlayRunner.CreateSiadany("teacher");
        game.StartGame();
        var before = game.DescribeState();
        var bot = Assert.IsType<AIPlayer>(game.PeekCurrentPlayer());
        var options = new SelfPlayOptions { Determinizations = 2, MaxCandidates = 3, Margin = 0 };

        var action = RolloutTeacher.Choose(game, bot, options, new Random(2));

        Assert.Equal(before, game.DescribeState());
        Assert.Contains(action, game.BuildBotObservation(bot).LegalActions);
    }

    [Fact]
    public void HeuristicBots_FinishAStandardGame()
    {
        var game = SelfPlayRunner.Create(GameMode.Standard, 3, "standard");
        var result = SelfPlayRunner.PlaySearchGame(game, new SelfPlayOptions { Determinizations = 0 }, new Random(4));
        Assert.True(result.Finished, result.Error);
    }

    [Fact]
    public void HeuristicBots_FinishAGame()
    {
        var game = SelfPlayRunner.CreateSiadany("heuristic");
        var result = SelfPlayRunner.PlaySearchGame(game, new SelfPlayOptions { Determinizations = 0 }, new Random(3));
        Assert.True(result.Finished, result.Error);
    }

    private static List<string> CardsInPlay(string state)
    {
        var parts = state.Split(';');
        return parts[6].Split(['|', ','], StringSplitOptions.RemoveEmptyEntries)
            .Concat(parts[7].Split(',', StringSplitOptions.RemoveEmptyEntries))
            .Concat(parts[8].Split(',', StringSplitOptions.RemoveEmptyEntries))
            .Select(card => card.Trim())
            .OrderBy(card => card)
            .ToList();
    }
}

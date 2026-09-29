using System.Text.Json;
using GameServer.Models;
using GameServer.Models.Context;
using GameServer.Models.Enums;
using GameServer.Models.impl;
using GameServer.Services;
using GameServer.Services.Bot;

namespace GameServer.Test;

public class NeuralBotTests
{
    private static readonly JsonSerializerOptions JsonOptions = new() { PropertyNameCaseInsensitive = true };

    private static JsonElement LoadFixture()
    {
        var path = Path.Combine(AppContext.BaseDirectory, "Fixtures", "bot_parity.json");
        return JsonDocument.Parse(File.ReadAllText(path)).RootElement;
    }

    private static NeuralBotModel FixtureModel(JsonElement fixture) =>
        NeuralBotModel.FromJson(fixture.GetProperty("model"), "fixture");

    [Fact]
    public void Fixture_FeatureVersionMatchesServer()
    {
        Assert.Equal(BotEncoding.FeatureVersion, LoadFixture().GetProperty("featureVersion").GetInt32());
    }

    [Fact]
    public void Encode_MatchesPythonEncoder()
    {
        foreach (var c in LoadFixture().GetProperty("cases").EnumerateArray())
        {
            var obs = c.GetProperty("observation").Deserialize<BotObservation>(JsonOptions)!;
            var expected = c.GetProperty("features").EnumerateArray().Select(v => v.GetSingle()).ToArray();

            var actual = BotEncoding.Encode(obs);

            Assert.Equal(expected.Length, actual.Length);
            for (var i = 0; i < expected.Length; i++)
                Assert.True(Math.Abs(expected[i] - actual[i]) < 1e-5, $"{obs.Phase}: feature {i} {actual[i]} != {expected[i]}");
        }
    }

    [Fact]
    public void ActionIndex_MatchesPythonMapping()
    {
        foreach (var c in LoadFixture().GetProperty("cases").EnumerateArray())
        {
            var obs = c.GetProperty("observation").Deserialize<BotObservation>(JsonOptions)!;
            var expected = c.GetProperty("legalIndices").EnumerateArray().Select(v => v.GetInt32()).ToList();

            var actual = obs.LegalActions.Select(a => BotEncoding.ActionIndex(a, obs)).Where(i => i >= 0)
                .Distinct().Order().ToList();

            Assert.Equal(expected, actual);
        }
    }

    [Fact]
    public void Forward_MatchesPythonLogitsAndChoice()
    {
        var fixture = LoadFixture();
        var model = FixtureModel(fixture);
        var policy = new NeuralBotPolicy(model);

        foreach (var c in fixture.GetProperty("cases").EnumerateArray())
        {
            var obs = c.GetProperty("observation").Deserialize<BotObservation>(JsonOptions)!;
            var expected = c.GetProperty("logits").EnumerateArray().Select(v => v.GetSingle()).ToArray();

            var logits = model.Forward(BotEncoding.Encode(obs));

            for (var i = 0; i < expected.Length; i++)
                Assert.True(Math.Abs(expected[i] - logits[i]) < 1e-3, $"logit {i} {logits[i]} != {expected[i]}");
            Assert.Equal(c.GetProperty("bestAction").GetString(), policy.ChooseAction(obs));
        }
    }

    [Theory]
    [InlineData(GameMode.Siadany, 4)]
    [InlineData(GameMode.Standard, 3)]
    [InlineData(GameMode.Standard, 2)]
    public void ModelBots_PlayFullRoundsWithLegalMoves(GameMode mode, int playerCount)
    {
        var policy = new NeuralBotPolicy(FixtureModel(LoadFixture()));
        var bots = Enumerable.Range(0, playerCount).Select(i => (IPlayer)new AIPlayer($"bot{i}")).ToList();
        var settings = new GameSettings { GameMode = mode, AllowRaise = true };
        var lobby = mode == GameMode.Siadany
            ? new LobbyContext("TEST", bots, [bots[0], bots[2]], [bots[1], bots[3]], settings)
            : new LobbyContext("TEST", bots, [], [], settings);

        var game = new GameService(lobby);
        game.StartGame();

        var roundsCompleted = 0;
        for (var step = 0; step < 5000 && game.CurrentPhase != GamePhase.GameOver && roundsCompleted < 5; step++)
        {
            if (game.CurrentPhase == GamePhase.ShowTable)
            {
                game.CurrentPhase = GamePhase.Playing;
                if (game.CompleteTake() != null) roundsCompleted++;
                continue;
            }

            var bot = (AIPlayer)game.GetGameState().CurrentPlayer;
            var obs = game.BuildBotObservation(bot);
            Assert.Contains(policy.ChooseAction(obs), obs.LegalActions);

            Assert.True(AiService.TryModelTurn(game, bot, policy), $"model move rejected in {obs.Phase}");
        }

        Assert.True(roundsCompleted >= 1 || game.CurrentPhase == GamePhase.GameOver);
    }
}

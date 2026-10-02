using System.Text.Json;
using GameServer.Models;
using GameServer.Models.Context;
using GameServer.Models.Enums;
using GameServer.Models.impl;
using GameServer.Services;
using GameServer.Utils;

namespace GameServer.Test;

public class ClassicBotPassTests
{
    [Theory]
    [InlineData(2, false)]
    [InlineData(3, false)]
    [InlineData(2, true)]
    [InlineData(3, true)]
    public void HumanPass_LetsBotsContinue(int players, bool allowRaise)
    {
        for (var gameIdx = 0; gameIdx < 3; gameIdx++)
        {
            var seated = new List<IPlayer> { new HumanPlayer("human", "gracz") };
            for (var i = 1; i < players; i++)
                seated.Add(new AIPlayer($"bot{i}"));

            var settings = new GameSettings
            {
                GameMode = GameMode.Standard,
                AllowRaise = allowRaise
            };
            var game = new GameService(new LobbyContext($"c{players}{allowRaise}{gameIdx}", seated, [], [], settings));
            game.StartGame();

            var guard = 0;
            while (game.CurrentPhase != GamePhase.GameOver && guard++ < 4000)
            {
                if (game.CurrentPhase == GamePhase.ShowTable)
                {
                    game.CurrentPhase = GamePhase.Playing;
                    game.CompleteTake();
                    continue;
                }

                var current = game.PeekCurrentPlayer();
                try
                {
                    if (current is AIPlayer bot)
                    {
                        AiService.ProcessTurn(game, bot);
                    }
                    else if (current != null)
                    {
                        ActAsHuman(game, current);
                    }
                    else
                    {
                        throw new InvalidOperationException($"Empty turn in {game.CurrentPhase}");
                    }

                    _ = game.GetGameState();
                    _ = game.GetUserState(seated[0]);
                }
                catch (Exception ex)
                {
                    throw new Exception(
                        $"players={players} raise={allowRaise} game={gameIdx} phase={game.CurrentPhase} actor={current?.Nickname} step={guard}: {ex.Message}",
                        ex);
                }
            }

            Assert.Equal(GamePhase.GameOver, game.CurrentPhase);
        }
    }

    [Fact]
    public void PassedPlayers_SerializeAfterPass()
    {
        var human = new HumanPlayer("human-conn", "gracz");
        var players = new List<IPlayer> { human, new AIPlayer("bot1"), new AIPlayer("bot2") };
        var game = new GameService(new LobbyContext("ser", players, [], [], new GameSettings
        {
            GameMode = GameMode.Standard,
            AllowRaise = false
        }));
        game.StartGame();
        var actor = game.PeekCurrentPlayer()!;
        game.PassBid(actor);
        var payload = new UpdateContext
        {
            GameCtx = game.GetGameState(),
            UserCtx = game.GetUserState(human)
        };
        var json = JsonSerializer.Serialize(payload, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Assert.Contains("passedPlayers", json);
    }

    [Fact]
    public void FindActor_RebindsAfterConnectionIdChanges()
    {
        var human = new HumanPlayer("old-conn", "gracz", "account-1");
        var players = new List<IPlayer> { human, new AIPlayer("bot1"), new AIPlayer("bot2") };
        var game = new GameService(new LobbyContext("rebind", players, [], [], new GameSettings
        {
            GameMode = GameMode.Standard,
            AllowRaise = false
        }));

        var actor = game.FindActor("new-conn", "account-1");

        Assert.Same(human, actor);
        Assert.Equal("new-conn", human.ConnectionId);
        Assert.Null(game.FindActor("someone-else", "missing"));
    }

    [Fact]
    public void ShowTableUpdate_Serializes()
    {
        var human = new HumanPlayer("human-conn", "gracz");
        var players = new List<IPlayer> { human, new AIPlayer("bot1"), new AIPlayer("bot2") };
        var game = new GameService(new LobbyContext("ser2", players, [], [], new GameSettings
        {
            GameMode = GameMode.Standard,
            AllowRaise = false
        }));
        game.StartGame();
        for (var step = 0; step < 80 && game.CurrentPhase != GamePhase.ShowTable; step++)
        {
            if (game.PeekCurrentPlayer() is AIPlayer bot)
                AiService.ProcessTurn(game, bot);
            else
                ActAsHuman(game, human);
        }

        Assert.Equal(GamePhase.ShowTable, game.CurrentPhase);
        var payload = new UpdateContext
        {
            GameCtx = game.GetGameState(),
            UserCtx = game.GetUserState(human)
        };
        var json = JsonSerializer.Serialize(payload, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Assert.Contains("takeWinner", json);
    }

    private static void ActAsHuman(GameService game, IPlayer human)
    {
        switch (game.CurrentPhase)
        {
            case GamePhase.Auction:
            case GamePhase.IncreaseBet:
                game.PassBid(human);
                break;
            case GamePhase.CardDistribution:
                var target = game.SeatedPlayers.First(p => p != human && p.Hand.Count == game.SeatedPlayers.Min(x => x.Hand.Count));
                game.DistributeCard(human, human.Hand[0].ShortName, target);
                break;
            case GamePhase.Playing:
                var state = game.GetGameState();
                var card = human.Hand.First(c =>
                    state.CardsOnTable.Count == 0 ||
                    CardUtils.CanPlay(c, state.CardsOnTable[0], human.Hand, state.CardsOnTable, state.TrumpSuit));
                game.PlayCard(human, card);
                break;
            default:
                throw new InvalidOperationException($"Human cannot act in {game.CurrentPhase}");
        }
    }
}

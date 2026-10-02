using System.Text.Json;
using GameServer.Services;
using GameServer.Services.SelfPlay;

namespace GameServer.Test;

public class PersistenceTests
{
    [Fact]
    public void Export_RoundTripsAStartedGameThroughJson()
    {
        var game = SelfPlayRunner.CreateSiadany("persist");
        game.StartGame();
        var bot = Assert.IsType<GameServer.Models.impl.AIPlayer>(game.PeekCurrentPlayer());
        game.PassBid(bot);

        var before = game.DescribeState();
        var json = JsonSerializer.Serialize(game.ExportPersisted(), TableStore.JsonOptions);
        var saved = JsonSerializer.Deserialize<GameServer.Models.Context.PersistedTable>(json, TableStore.JsonOptions);
        Assert.NotNull(saved);

        var restored = GameService.FromPersisted(saved, null);
        Assert.Equal(before, restored.DescribeState());
        Assert.Equal(game.GameId, restored.GameId);
    }
}

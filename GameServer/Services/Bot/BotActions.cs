using GameServer.Models.impl;

namespace GameServer.Services;

/// <summary>Applies an action string produced by <see cref="Bot.BotEncoding"/> / the rollout teacher.</summary>
public static class BotActions
{
    public static void Apply(GameService game, AIPlayer player, string action)
    {
        var parts = action.Split(':');
        switch (parts[0])
        {
            case "pass":
                game.PassBid(player);
                break;
            case "bid":
                if (parts.Length != 2 || !int.TryParse(parts[1], out var bid))
                    throw new InvalidOperationException($"Bad bid action '{action}'");
                game.PlaceBid(player, bid);
                break;
            case "give":
                if (parts.Length != 3 || !int.TryParse(parts[2], out var seat))
                    throw new InvalidOperationException($"Bad give action '{action}'");
                game.DistributeCard(player, parts[1], game.GetPlayerAtSeat(seat));
                break;
            case "play":
                if (parts.Length != 2)
                    throw new InvalidOperationException($"Bad play action '{action}'");
                var card = player.Hand.FirstOrDefault(c => c.ShortName == parts[1])
                    ?? throw new InvalidOperationException($"Card {parts[1]} is not in hand");
                game.PlayCard(player, card);
                break;
            default:
                throw new InvalidOperationException($"Unknown action '{action}'");
        }
    }
}

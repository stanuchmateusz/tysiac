using GameServer.Models;
using GameServer.Models.Context;
using GameServer.Models.Enums;
using GameServer.Models.impl;
using GameServer.Services.Bot;
using GameServer.Utils;
using Serilog;

namespace GameServer.Services;

public static class AiService
{

    public static void ProcessTurn(GameService gameService, AIPlayer player, NeuralBotPolicy? policy = null)
    {
        if (policy != null
            && policy.Handles(gameService.CurrentPhase, gameService.GetGameState().GameMode.ToString())
            && TryModelTurn(gameService, player, policy))
            return;

        var gameCtx = gameService.GetGameState();
        var userCtx = gameService.GetUserState(player);
        Log.Debug("Game Stage {Stage}", gameCtx.GamePhase);
        Log.Debug("Processing move for {BotName}", userCtx.Me.Nickname);
        var cardsString = userCtx.Hand.Select(v => v + " ");
        Log.Debug("[ {Cards}] player cards", cardsString);
        switch (gameCtx.GamePhase)
        {
            case GamePhase.Auction:
                {
                    ProcessAuction(gameService, player, gameCtx, userCtx);
                    break;
                }
            case GamePhase.IncreaseBet:
                {
                    ProcessIncreaseBet(gameService, player, gameCtx, userCtx);
                    break;
                }
            case GamePhase.CardDistribution:
                {
                    ProcessCardDistribution(gameService, player, userCtx);
                    break;
                }
            case GamePhase.Playing:
                {
                    ProcessPlaying(gameService, player, userCtx, gameCtx);
                    break;
                }
            case GamePhase.Start:
            case GamePhase.GameOver:
            case GamePhase.ShowTable:
            default:
                {
                    Log.Debug("Game Phase {Phase}", gameCtx.GamePhase);
                    break;
                }
        }
    }

    public static bool TryModelTurn(GameService gameService, AIPlayer player, NeuralBotPolicy policy)
    {
        string? action = null;
        try
        {
            var obs = gameService.BuildBotObservation(player);
            action = policy.ChooseAction(obs);
            if (action == null)
                return false;

            BotActions.Apply(gameService, player, action);
            Log.Debug("Neural bot {Bot} chose {Action}", player.Nickname, action);
            return true;
        }
        catch (Exception ex)
        {
            Log.Warning(ex, "Neural bot action {Action} failed for {Bot}; falling back to heuristic", action, player.Nickname);
            return false;
        }
    }

    private static void ProcessCardDistribution(GameService gameService, AIPlayer player, UserContext userCtx)
    {
        var botHand = userCtx.Hand;
        if (userCtx.OtherPlayers.Count == 0)
            return;

        var minCards = userCtx.OtherPlayersCards.Min();
        var minIndex = userCtx.OtherPlayersCards.IndexOf(minCards);
        var target = userCtx.OtherPlayers[minIndex];

        var cardToGive = ChooseGiveCard(botHand);

        Log.Debug("Bot gives {Card} to {Player}", cardToGive, player);
        gameService.DistributeCard(player, cardToGive.ShortName,
            gameService.GetPlayerFromRoom(target.ConnectionId) ?? throw new InvalidOperationException("Bot target not found"));
    }

    private static void ProcessPlaying(GameService gameService, AIPlayer player, UserContext userCtx, GameContext gameCtx)
    {
        var botHand = userCtx.Hand;
        var cards = botHand.Where(card => gameCtx.CardsOnTable.Count > 0 && CardUtils.CanPlay(card, gameCtx.CardsOnTable[0], botHand,
            gameCtx.CardsOnTable, gameCtx.TrumpSuit)).ToList();
        if (cards.Count == 0)
        {
            cards = botHand;
        }
        var card = CardUtils.GetCardToPlay(cards, gameCtx.CardsOnTable.Count > 0 ? gameCtx.CardsOnTable[^1] : null);
        gameService.PlayCard(player, card);
        Log.Debug("Bot plays {Card}", card);
    }

    private static void ProcessIncreaseBet(GameService gameService, AIPlayer player, GameContext gameCtx, UserContext userCtx)
    {
        var possibleToPLay = CurrentBid(userCtx);
        var currentBid = gameCtx.CurrentBet;
        Log.Debug("Points :{Points}", possibleToPLay);

        if (currentBid <= possibleToPLay)
        {
            // make sure that bid is a multiple of 10
            var res = (int)possibleToPLay - ((int)possibleToPLay % 10);
            if (res <= currentBid)
            {
                gameService.PassBid(player);
                Log.Debug("Bot passes");
                return;
            }
            gameService.PlaceBid(player, res);
            Log.Debug("Bot bids {Bid}", res);
        }
        else
        {
            gameService.PassBid(player);
            Log.Debug("Bot passes");
        }
    }

    private static void ProcessAuction(GameService gameService, AIPlayer player, GameContext gameCtx, UserContext userCtx)
    {
        var possibleToPLay = CurrentBid(userCtx);
        var currentBid = gameCtx.CurrentBet;
        Log.Debug("Points :{Points}", possibleToPLay);

        if (currentBid + 10 <= possibleToPLay)
        {
            gameService.PlaceBid(player, currentBid + 10);
            Log.Debug("Bot bids {Bid}", currentBid + 10);
        }
        else
        {
            gameService.PassBid(player);
            Log.Debug("Bot passes");
        }
    }

    /// <summary>
    /// Action the heuristic bot would take, without applying it. Included in the rollout teacher's candidate set
    /// so search only replaces the heuristic when a rollout is actually better.
    /// </summary>
    public static string? SuggestAction(GameService game, AIPlayer player)
    {
        var gameCtx = game.GetGameState();
        var userCtx = game.GetUserState(player);
        switch (gameCtx.GamePhase)
        {
            case GamePhase.Auction:
                {
                    var possible = CurrentBid(userCtx);
                    if (gameCtx.CurrentBet + 10 <= possible)
                        return $"bid:{gameCtx.CurrentBet + 10}";
                    return "pass";
                }
            case GamePhase.IncreaseBet:
                {
                    var possible = CurrentBid(userCtx);
                    if (gameCtx.CurrentBet > possible)
                        return "pass";
                    var res = (int)possible - (int)possible % 10;
                    return res <= gameCtx.CurrentBet ? "pass" : $"bid:{res}";
                }
            case GamePhase.CardDistribution:
                {
                    if (userCtx.OtherPlayers.Count == 0 || userCtx.Hand.Count == 0)
                        return null;
                    var minCards = userCtx.OtherPlayersCards.Min();
                    var minIndex = userCtx.OtherPlayersCards.IndexOf(minCards);
                    var obs = game.BuildBotObservation(player);
                    var targetSeat = (obs.Seat + 1 + minIndex) % obs.NumSeats;
                    return $"give:{ChooseGiveCard(userCtx.Hand).ShortName}:{targetSeat}";
                }
            case GamePhase.Playing:
                {
                    var botHand = userCtx.Hand;
                    var cards = botHand.Where(card => gameCtx.CardsOnTable.Count > 0 && CardUtils.CanPlay(card, gameCtx.CardsOnTable[0], botHand,
                        gameCtx.CardsOnTable, gameCtx.TrumpSuit)).ToList();
                    if (cards.Count == 0)
                        cards = botHand;
                    if (cards.Count == 0)
                        return null;
                    var card = CardUtils.GetCardToPlay(cards, gameCtx.CardsOnTable.Count > 0 ? gameCtx.CardsOnTable[^1] : null);
                    return $"play:{card.ShortName}";
                }
            default:
                return null;
        }
    }

    private static ICard ChooseGiveCard(List<ICard> botHand)
    {
        var cardToGive = botHand.OrderBy(card => card.Points).First();
        var trumps = CardUtils.GetTrumps(botHand);
        var queens = botHand.Where(c => c.Rank == CardRank.Queen).ToList();
        if (queens.Any(c => !trumps.Contains(c.Suit)))
            cardToGive = queens[0];
        return cardToGive;
    }

    private static double CurrentBid(UserContext userCtx)
    {
        var botHand = userCtx.Hand;
        const int maxBid = 220;
        const double halfTrumpPercentage = 0.2;
        const double randomRisc = 0.2;
        const int baseVal = 50;
        var trumps = CardUtils.GetTrumps(botHand);
        var asAndTenBonus =
            trumps.Where(trump =>
                botHand.Select(c => c.Suit == trump && c.Rank == CardRank.As).Any())
                .Sum(trump => 10);
        var pointsFromTrumps = trumps.Select(CardUtils.GetTrumpPoints).Sum();
        var halfTrumps = CardUtils.GetHalfTrumps(botHand)
            .Select(c => CardUtils.GetTrumpPoints(c.Suit))
            .Select(v => (int)(v * halfTrumpPercentage)).Sum();

        var possibleToPLay = pointsFromTrumps + halfTrumps;
        possibleToPLay += botHand.Select(c => c.Points).Sum(arg => arg);
        var random = new Random().Next((int)(possibleToPLay * randomRisc));
        possibleToPLay += random;
        if (possibleToPLay == 0)
            possibleToPLay = maxBid;
        return Math.Min(baseVal + asAndTenBonus + possibleToPLay, maxBid);// make sure not to bet over MAX
    }
}
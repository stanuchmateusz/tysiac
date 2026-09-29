namespace GameServer.Services.Bot;

/// <summary>
/// Observation -> feature vector and action string <-> output index.
/// Must stay equivalent to ml/tysiac_ml/encoding.py (checked by BotEncodingParityTests).
/// </summary>
public static class BotEncoding
{
    public const int FeatureVersion = 1;
    public const int FeatureSize = 373;

    private static readonly string[] Suits = ["Spades", "Clubs", "Hearts", "Diamonds"];
    private static readonly string[] SuitLetters = ["S", "C", "H", "D"];
    private static readonly string[] Ranks = ["9", "J", "Q", "K", "10", "A"];
    private static readonly string[] Phases = ["Auction", "IncreaseBet", "CardDistribution", "Playing"];
    private static readonly string[] Modes = ["Siadany", "Standard"];
    private static readonly int[] SeatCounts = [2, 3, 4];

    private const int MaxSeats = 4;
    private const int NumCards = 24;
    private const int PlayOffset = 0;
    private const int GiveOffset = PlayOffset + NumCards;
    private const int BidOffset = GiveOffset + NumCards * MaxSeats;
    private const int MinBid = 100;
    private const int BidStep = 10;
    private const int MaxBid = 400;
    public const int ActionSize = BidOffset + 1 + (MaxBid - MinBid) / BidStep;

    private static int RankPoints(string rank) => rank switch
    {
        "A" => 11,
        "10" => 10,
        "K" => 4,
        "Q" => 3,
        "J" => 2,
        _ => 0
    };

    private static string RankOf(string card) => card[..^1];
    private static int SuitIndex(string card) => Array.IndexOf(SuitLetters, card[^1..]);

    public static int CardIndex(string card) =>
        SuitIndex(card) * Ranks.Length + Array.IndexOf(Ranks, RankOf(card));

    private static int RelSeat(int seat, int me, int numSeats) => (seat - me + numSeats) % numSeats;

    public static int ActionIndex(string action, BotObservation obs)
    {
        var parts = action.Split(':');
        switch (parts[0])
        {
            case "play":
                return PlayOffset + CardIndex(parts[1]);
            case "give":
                var rel = RelSeat(int.Parse(parts[2]), obs.Seat, obs.NumSeats);
                return GiveOffset + CardIndex(parts[1]) * MaxSeats + rel;
            case "pass":
                return BidOffset;
            case "bid":
                var bid = int.Parse(parts[1]);
                if (bid <= MinBid || bid > MaxBid || bid % BidStep != 0) return -1;
                return BidOffset + (bid - MinBid) / BidStep;
            default:
                return -1;
        }
    }

    public static float[] Encode(BotObservation obs)
    {
        var f = new float[FeatureSize];
        var n = obs.NumSeats;
        var me = obs.Seat;
        var myTeam = obs.SeatTeams[me];
        var o = 0;

        OneHot(f, ref o, Phases.Length, Array.IndexOf(Phases, obs.Phase));
        OneHot(f, ref o, Modes.Length, Array.IndexOf(Modes, obs.GameMode));
        OneHot(f, ref o, SeatCounts.Length, Array.IndexOf(SeatCounts, n));

        foreach (var c in obs.Hand) f[o + CardIndex(c)] = 1f;
        o += NumCards;

        for (var i = 0; i < obs.CardsOnTable.Count && i < obs.TableSeats.Count; i++)
            f[o + RelSeat(obs.TableSeats[i], me, n) * NumCards + CardIndex(obs.CardsOnTable[i])] = 1f;
        o += MaxSeats * NumCards;

        if (obs.CardsOnTable.Count > 0) f[o + SuitIndex(obs.CardsOnTable[0])] = 1f;
        o += Suits.Length;

        foreach (var p in obs.PlayedCards)
            f[o + RelSeat(p.Seat, me, n) * NumCards + CardIndex(p.Card)] = 1f;
        o += MaxSeats * NumCards;

        foreach (var g in obs.GivenCards)
            f[o + RelSeat(g.TargetSeat, me, n) * NumCards + CardIndex(g.Card)] = 1f;
        o += MaxSeats * NumCards;

        foreach (var suit in new[] { obs.Trump, obs.QueuedTrump })
        {
            var idx = suit == null ? -1 : Array.IndexOf(Suits, suit);
            f[o + (idx >= 0 ? idx : Suits.Length)] = 1f;
            o += Suits.Length + 1;
        }

        var oMine = o;
        var oOpp = o + Suits.Length;
        foreach (var m in obs.Melds)
        {
            var idx = Array.IndexOf(Suits, m.Suit);
            if (idx >= 0) f[(m.Team == myTeam ? oMine : oOpp) + idx] = 1f;
        }
        o += 2 * Suits.Length;

        for (var s = 0; s < n; s++)
            if (s != me && obs.SeatTeams[s] == myTeam) f[o + RelSeat(s, me, n)] = 1f;
        o += MaxSeats;

        foreach (var s in obs.PassedSeats) f[o + RelSeat(s, me, n)] = 1f;
        o += MaxSeats;

        f[o + (obs.BidWinnerSeat is { } bw ? RelSeat(bw, me, n) : MaxSeats)] = 1f;
        o += MaxSeats + 1;

        var myRound = myTeam != null ? obs.TeamRoundPoints.GetValueOrDefault(myTeam) : 0;
        var oppRound = obs.TeamRoundPoints.Where(kv => kv.Key != myTeam).Sum(kv => kv.Value);
        var myTotal = myTeam != null ? obs.TeamTotalScores.GetValueOrDefault(myTeam) : 0;
        var oppTotals = obs.TeamTotalScores.Where(kv => kv.Key != myTeam).Select(kv => kv.Value).ToList();
        var bet = obs.CurrentBet;
        f[o++] = (float)((double)bet / MaxBid);
        f[o++] = (float)((double)(bet - MinBid) / (MaxBid - MinBid));
        f[o++] = (float)(myRound / 120.0);
        f[o++] = (float)(oppRound / 120.0);
        f[o++] = (float)(myTotal / 1000.0);
        f[o++] = (float)((oppTotals.Count > 0 ? oppTotals.Max() : 0) / 1000.0);
        f[o++] = (float)(obs.Hand.Count / 12.0);
        f[o++] = (float)((double)obs.PlayedCards.Count / NumCards);
        f[o++] = (float)(obs.Hand.Sum(c => RankPoints(RankOf(c))) / 120.0);

        for (var si = 0; si < SuitLetters.Length; si++)
        {
            var suited = obs.Hand.Where(c => c[^1..] == SuitLetters[si]).Select(RankOf).ToList();
            if (suited.Contains("Q") && suited.Contains("K")) f[o + si] = 1f;
            f[o + Suits.Length + si] = (float)(suited.Count / 6.0);
        }
        o += 2 * Suits.Length;

        if (o != FeatureSize)
            throw new InvalidOperationException($"Feature layout mismatch: {o} != {FeatureSize}");
        return f;
    }

    private static void OneHot(float[] f, ref int offset, int size, int idx)
    {
        if (idx >= 0) f[offset + idx] = 1f;
        offset += size;
    }
}

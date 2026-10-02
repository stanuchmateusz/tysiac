using System.Diagnostics.CodeAnalysis;
using System.Text;
using GameServer.Models.Enums;

namespace GameServer.Models.impl;

public class Card : ICard
{
    public CardRank Rank { get; }
    public CardSuit Suit { get; }
    public ushort Points { get; }
    public string ShortName { get; }

    public Card(CardRank rank, CardSuit suit)
    {
        Rank = rank;
        Suit = suit;
        Points = CalculatePoints();
        ShortName = GetShortName();
    }

    public static bool TryFromShortName(string? shortName, [NotNullWhen(true)] out Card? card)
    {
        card = null;
        if (string.IsNullOrWhiteSpace(shortName) || shortName.Length < 2)
            return false;

        var normalized = shortName.Trim().ToUpperInvariant();
        var suit = normalized[^1] switch
        {
            'S' => CardSuit.Spades,
            'C' => CardSuit.Clubs,
            'H' => CardSuit.Hearts,
            'D' => CardSuit.Diamonds,
            _ => (CardSuit)0
        };
        if (suit == 0)
            return false;

        var rank = normalized[..^1] switch
        {
            "A" => CardRank.As,
            "K" => CardRank.King,
            "Q" => CardRank.Queen,
            "J" => CardRank.Jack,
            "10" => CardRank.Ten,
            "9" => CardRank.Nine,
            _ => (CardRank)0
        };
        if (rank == 0)
            return false;

        card = new Card(rank, suit);
        return true;
    }

    private string GetShortName()
    {
        return new StringBuilder()
            .Append(Rank switch
            {
                CardRank.As => "A",
                CardRank.King => "K",
                CardRank.Queen => "Q",
                CardRank.Jack => "J",
                CardRank.Ten => "10",
                CardRank.Nine => "9",
                _ => throw new ArgumentOutOfRangeException($"Unsupported card suit '{Suit}' for generating short name.")
            })
            .Append(Suit switch
            {
                CardSuit.Spades => "S",
                CardSuit.Clubs => "C",
                CardSuit.Hearts => "H",
                CardSuit.Diamonds => "D",
                _ => throw new ArgumentOutOfRangeException($"Unsupported card suit '{Suit}' for generating short name.")
            })
            .ToString();
    }
    private ushort CalculatePoints()
    {
        return Rank switch
        {
            CardRank.As => 11,
            CardRank.King => 4,
            CardRank.Queen => 3,
            CardRank.Jack => 2,
            CardRank.Ten => 10,
            _ => 0
        };
    }

    public override string ToString()
    {
        return Rank + " of " + Suit;
    }
}
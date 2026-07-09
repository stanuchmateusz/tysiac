using GameServer.Models;
using GameServer.Models.Enums;
using GameServer.Models.impl;
using GameServer.Utils;

namespace GameServer.Test;

public class MeldDetectionTests
{
    [Fact]
    public void ShouldRegisterMeld_Standard_QueenWithKingLeadingTrick_ReturnsTrue()
    {
        var queen = new Card(CardRank.Queen, CardSuit.Hearts);
        var hand = new List<ICard>
        {
            new Card(CardRank.King, CardSuit.Hearts),
            new Card(CardRank.Ten, CardSuit.Spades),
        };

        Assert.True(CardUtils.ShouldRegisterMeld(GameMode.Standard, queen, null, null, hand));
    }

    [Fact]
    public void ShouldRegisterMeld_Standard_KingOnOpponentQueen_ReturnsFalse()
    {
        var king = new Card(CardRank.King, CardSuit.Hearts);
        var queenOnTable = new Card(CardRank.Queen, CardSuit.Hearts);
        var firstOnTable = new Card(CardRank.Ten, CardSuit.Spades);
        var hand = new List<ICard> { king };

        Assert.False(CardUtils.ShouldRegisterMeld(GameMode.Standard, king, firstOnTable, queenOnTable, hand));
    }

    [Fact]
    public void ShouldRegisterMeld_Siadany_KingOnOpponentQueen_ReturnsTrue()
    {
        var king = new Card(CardRank.King, CardSuit.Hearts);
        var queenOnTable = new Card(CardRank.Queen, CardSuit.Hearts);
        var firstOnTable = new Card(CardRank.Ten, CardSuit.Spades);
        var hand = new List<ICard> { king };

        Assert.True(CardUtils.ShouldRegisterMeld(GameMode.Siadany, king, firstOnTable, queenOnTable, hand));
    }

    [Fact]
    public void ShouldRegisterMeld_Standard_QueenWithoutKing_ReturnsFalse()
    {
        var queen = new Card(CardRank.Queen, CardSuit.Hearts);
        var hand = new List<ICard>
        {
            new Card(CardRank.Ten, CardSuit.Hearts),
            new Card(CardRank.Jack, CardSuit.Spades),
        };

        Assert.False(CardUtils.ShouldRegisterMeld(GameMode.Standard, queen, null, null, hand));
    }

    [Fact]
    public void ShouldRegisterMeld_Standard_QueenWithKingNotLeading_ReturnsFalse()
    {
        var queen = new Card(CardRank.Queen, CardSuit.Hearts);
        var firstOnTable = new Card(CardRank.Ten, CardSuit.Spades);
        var hand = new List<ICard>
        {
            new Card(CardRank.King, CardSuit.Hearts),
        };

        Assert.False(CardUtils.ShouldRegisterMeld(GameMode.Standard, queen, firstOnTable, firstOnTable, hand));
    }

    [Theory]
    [InlineData(CardSuit.Hearts, 100)]
    [InlineData(CardSuit.Diamonds, 80)]
    [InlineData(CardSuit.Clubs, 60)]
    [InlineData(CardSuit.Spades, 40)]
    public void GetTrumpPoints_ReturnsExpectedValues(CardSuit suit, int expected)
    {
        Assert.Equal(expected, CardUtils.GetTrumpPoints(suit));
    }
}

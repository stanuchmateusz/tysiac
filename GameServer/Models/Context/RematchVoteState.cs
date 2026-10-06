namespace GameServer.Models.Context;

public class RematchVoteState
{
    public int VotesNeeded { get; set; }
    public int VotesCount { get; set; }
    public List<string> VotedPlayerIds { get; set; } = [];
    public List<string> DeclinedPlayerIds { get; set; } = [];
    public List<string> VotedPlayerNicknames { get; set; } = [];
    public List<string> DeclinedPlayerNicknames { get; set; } = [];
}

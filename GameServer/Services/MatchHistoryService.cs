using GameServer.Data;
using GameServer.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Serilog;

namespace GameServer.Services;

public sealed class RankingEntryDto
{
    public Guid UserId { get; set; }
    public string DisplayName { get; set; } = "";
    public int Games { get; set; }
    public int Wins { get; set; }
    public int ScoreSum { get; set; }
    public double AverageScore { get; set; }
}

public sealed class MyMatchSeatDto
{
    public string Nickname { get; set; } = "";
    public string Team { get; set; } = "";
    public int FinalScore { get; set; }
    public bool IsWinner { get; set; }
    public bool IsBot { get; set; }
}

public sealed class MyMatchDto
{
    public string GameId { get; set; } = "";
    public string RoomCode { get; set; } = "";
    public string GameMode { get; set; } = "";
    public DateTimeOffset EndedAt { get; set; }
    public int FinalScore { get; set; }
    public bool Won { get; set; }
    public string Team { get; set; } = "";
    public List<MyMatchSeatDto> Seats { get; set; } = [];
}

public class MatchHistoryService(IServiceScopeFactory scopes)
{
    public void RecordFinished(GameService game)
    {
        var draft = game.ExportFinishedMatch();
        if (draft == null)
            return;

        try
        {
            using var scope = scopes.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            Record(db, draft);
        }
        catch (Exception ex)
        {
            Log.Warning(ex, "Failed to record finished game {GameId}", game.GameId);
        }
    }

    public static void Record(AppDbContext db, FinishedMatchDraft draft)
    {
        if (db.FinishedGames.Any(g => g.GameId == draft.GameId))
            return;

        var parsed = draft.Seats
            .Where(s => !s.IsBot && Guid.TryParse(s.PlayerId, out _))
            .Select(s => Guid.Parse(s.PlayerId))
            .Distinct()
            .ToList();
        var known = db.Users.Where(u => parsed.Contains(u.Id)).Select(u => u.Id).ToHashSet();

        var finished = new FinishedGame
        {
            Id = Guid.NewGuid(),
            GameId = draft.GameId,
            RoomCode = draft.RoomCode,
            GameMode = draft.GameMode,
            EndedAt = DateTimeOffset.UtcNow,
            Seats = draft.Seats.Select(seat => new FinishedGameSeat
            {
                Id = Guid.NewGuid(),
                PlayerId = seat.PlayerId,
                Nickname = seat.Nickname.Length <= 25 ? seat.Nickname : seat.Nickname[..25],
                Team = seat.Team,
                FinalScore = seat.FinalScore,
                IsWinner = seat.IsWinner,
                IsBot = seat.IsBot,
                Seat = seat.Seat,
                UserId = !seat.IsBot && Guid.TryParse(seat.PlayerId, out var userId) && known.Contains(userId)
                    ? userId
                    : null
            }).ToList()
        };

        db.FinishedGames.Add(finished);
        try
        {
            db.SaveChanges();
        }
        catch (DbUpdateException ex)
        {
            Log.Debug(ex, "Finished game {GameId} was already recorded", draft.GameId);
        }
    }

    public async Task<List<RankingEntryDto>> GetRankingAsync(CancellationToken ct = default)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var seats = await db.FinishedGameSeats
            .Where(s => s.UserId != null && !s.IsBot)
            .Select(s => new { UserId = s.UserId!.Value, s.IsWinner, s.FinalScore })
            .ToListAsync(ct);
        if (seats.Count == 0)
            return [];

        var ids = seats.Select(s => s.UserId).Distinct().ToList();
        var names = await db.Users
            .Where(u => ids.Contains(u.Id))
            .ToDictionaryAsync(u => u.Id, u => u.DisplayName, ct);

        return seats
            .GroupBy(s => s.UserId)
            .Select(group =>
            {
                var games = group.Count();
                var scoreSum = group.Sum(s => s.FinalScore);
                return new RankingEntryDto
                {
                    UserId = group.Key,
                    DisplayName = names.GetValueOrDefault(group.Key) ?? "",
                    Games = games,
                    Wins = group.Count(s => s.IsWinner),
                    ScoreSum = scoreSum,
                    AverageScore = games == 0 ? 0 : (double)scoreSum / games
                };
            })
            .OrderByDescending(row => row.Wins)
            .ThenByDescending(row => row.AverageScore)
            .ThenByDescending(row => row.Games)
            .ToList();
    }

    public async Task<List<MyMatchDto>> GetMatchesAsync(Guid userId, CancellationToken ct = default)
    {
        using var scope = scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var games = await db.FinishedGames
            .Include(g => g.Seats)
            .Where(g => g.Seats.Any(s => s.UserId == userId))
            .OrderByDescending(g => g.EndedAt)
            .Take(50)
            .ToListAsync(ct);

        return games.Select(game =>
        {
            var mine = game.Seats.First(s => s.UserId == userId);
            return new MyMatchDto
            {
                GameId = game.GameId,
                RoomCode = game.RoomCode,
                GameMode = game.GameMode,
                EndedAt = game.EndedAt,
                FinalScore = mine.FinalScore,
                Won = mine.IsWinner,
                Team = mine.Team,
                Seats = game.Seats
                    .OrderBy(s => s.Seat)
                    .Select(s => new MyMatchSeatDto
                    {
                        Nickname = s.Nickname,
                        Team = s.Team,
                        FinalScore = s.FinalScore,
                        IsWinner = s.IsWinner,
                        IsBot = s.IsBot
                    })
                    .ToList()
            };
        }).ToList();
    }
}

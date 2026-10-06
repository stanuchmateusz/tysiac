using Microsoft.EntityFrameworkCore;

namespace GameServer.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<UserAccount> Users => Set<UserAccount>();
    public DbSet<PasskeyCredential> PasskeyCredentials => Set<PasskeyCredential>();
    public DbSet<FinishedGame> FinishedGames => Set<FinishedGame>();
    public DbSet<FinishedGameSeat> FinishedGameSeats => Set<FinishedGameSeat>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        var user = modelBuilder.Entity<UserAccount>();
        user.ToTable("Users");
        user.HasKey(u => u.Id);
        user.Property(u => u.DisplayName).HasMaxLength(25).IsRequired();
        user.Property(u => u.Avatar).HasMaxLength(256);
        user.Property(u => u.Email).HasMaxLength(128);
        user.HasIndex(u => u.Email)
            .IsUnique()
            .HasFilter("\"Email\" IS NOT NULL");
        user.Property(u => u.PasswordHash).HasMaxLength(256);
        user.Property(u => u.DiscordUserId).HasMaxLength(32);
        user.HasIndex(u => u.DiscordUserId)
            .IsUnique()
            .HasFilter("\"DiscordUserId\" IS NOT NULL");
        user.Property(u => u.GoogleSubjectId).HasMaxLength(64);
        user.HasIndex(u => u.GoogleSubjectId)
            .IsUnique()
            .HasFilter("\"GoogleSubjectId\" IS NOT NULL");

        var passkey = modelBuilder.Entity<PasskeyCredential>();
        passkey.ToTable("PasskeyCredentials");
        passkey.HasKey(p => p.Id);
        passkey.Property(p => p.CredentialId).IsRequired();
        passkey.Property(p => p.PublicKey).IsRequired();
        passkey.HasIndex(p => p.CredentialId).IsUnique();
        passkey.HasOne(p => p.User)
            .WithMany(u => u.Passkeys)
            .HasForeignKey(p => p.UserId)
            .OnDelete(DeleteBehavior.Cascade);

        var game = modelBuilder.Entity<FinishedGame>();
        game.ToTable("FinishedGames");
        game.HasKey(g => g.Id);
        game.Property(g => g.GameId).HasMaxLength(64).IsRequired();
        game.Property(g => g.RoomCode).HasMaxLength(16).IsRequired();
        game.Property(g => g.GameMode).HasMaxLength(32).IsRequired();
        game.HasIndex(g => g.GameId).IsUnique();

        var seat = modelBuilder.Entity<FinishedGameSeat>();
        seat.ToTable("FinishedGameSeats");
        seat.HasKey(s => s.Id);
        seat.Property(s => s.PlayerId).HasMaxLength(64).IsRequired();
        seat.Property(s => s.Nickname).HasMaxLength(25).IsRequired();
        seat.Property(s => s.Team).HasMaxLength(16).IsRequired();
        seat.HasIndex(s => s.UserId);
        seat.HasOne(s => s.Game)
            .WithMany(g => g.Seats)
            .HasForeignKey(s => s.FinishedGameId)
            .OnDelete(DeleteBehavior.Cascade);
        seat.HasOne(s => s.User)
            .WithMany()
            .HasForeignKey(s => s.UserId)
            .OnDelete(DeleteBehavior.SetNull);
    }
}

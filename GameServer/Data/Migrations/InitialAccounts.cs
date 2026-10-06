using System.Diagnostics.CodeAnalysis;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace GameServer.Data.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261002190000_InitialAccounts")]
[ExcludeFromCodeCoverage]
public class InitialAccounts : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.CreateTable(
            name: "Users",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                DisplayName = table.Column<string>(type: "character varying(25)", maxLength: 25, nullable: false),
                Avatar = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                DiscordUserId = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Users", x => x.Id);
            });

        migrationBuilder.CreateIndex(
            name: "IX_Users_DiscordUserId",
            table: "Users",
            column: "DiscordUserId",
            unique: true,
            filter: "\"DiscordUserId\" IS NOT NULL");

        migrationBuilder.CreateTable(
            name: "FinishedGames",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                GameId = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                RoomCode = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                GameMode = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                EndedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_FinishedGames", x => x.Id);
            });

        migrationBuilder.CreateIndex(
            name: "IX_FinishedGames_GameId",
            table: "FinishedGames",
            column: "GameId",
            unique: true);

        migrationBuilder.CreateTable(
            name: "PasskeyCredentials",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                UserId = table.Column<Guid>(type: "uuid", nullable: false),
                CredentialId = table.Column<byte[]>(type: "bytea", nullable: false),
                PublicKey = table.Column<byte[]>(type: "bytea", nullable: false),
                SignCount = table.Column<long>(type: "bigint", nullable: false),
                AaGuid = table.Column<Guid>(type: "uuid", nullable: true),
                Transports = table.Column<string>(type: "text", nullable: true),
                CreatedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_PasskeyCredentials", x => x.Id);
                table.ForeignKey(
                    name: "FK_PasskeyCredentials_Users_UserId",
                    column: x => x.UserId,
                    principalTable: "Users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_PasskeyCredentials_CredentialId",
            table: "PasskeyCredentials",
            column: "CredentialId",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_PasskeyCredentials_UserId",
            table: "PasskeyCredentials",
            column: "UserId");

        migrationBuilder.CreateTable(
            name: "FinishedGameSeats",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                FinishedGameId = table.Column<Guid>(type: "uuid", nullable: false),
                UserId = table.Column<Guid>(type: "uuid", nullable: true),
                PlayerId = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                Nickname = table.Column<string>(type: "character varying(25)", maxLength: 25, nullable: false),
                Team = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                FinalScore = table.Column<int>(type: "integer", nullable: false),
                IsWinner = table.Column<bool>(type: "boolean", nullable: false),
                IsBot = table.Column<bool>(type: "boolean", nullable: false),
                Seat = table.Column<int>(type: "integer", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_FinishedGameSeats", x => x.Id);
                table.ForeignKey(
                    name: "FK_FinishedGameSeats_FinishedGames_FinishedGameId",
                    column: x => x.FinishedGameId,
                    principalTable: "FinishedGames",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_FinishedGameSeats_Users_UserId",
                    column: x => x.UserId,
                    principalTable: "Users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
            });

        migrationBuilder.CreateIndex(
            name: "IX_FinishedGameSeats_FinishedGameId",
            table: "FinishedGameSeats",
            column: "FinishedGameId");

        migrationBuilder.CreateIndex(
            name: "IX_FinishedGameSeats_UserId",
            table: "FinishedGameSeats",
            column: "UserId");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(name: "FinishedGameSeats");
        migrationBuilder.DropTable(name: "PasskeyCredentials");
        migrationBuilder.DropTable(name: "FinishedGames");
        migrationBuilder.DropTable(name: "Users");
    }
}

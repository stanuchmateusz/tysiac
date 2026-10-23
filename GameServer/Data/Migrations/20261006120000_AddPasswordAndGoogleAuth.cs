using System.Diagnostics.CodeAnalysis;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace GameServer.Data.Migrations;

[DbContext(typeof(AppDbContext))]
[Migration("20261006120000_AddPasswordAndGoogleAuth")]
[ExcludeFromCodeCoverage]
public class AddPasswordAndGoogleAuth : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "Email",
            table: "Users",
            type: "character varying(128)",
            maxLength: 128,
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "PasswordHash",
            table: "Users",
            type: "character varying(256)",
            maxLength: 256,
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "GoogleSubjectId",
            table: "Users",
            type: "character varying(64)",
            maxLength: 64,
            nullable: true);

        migrationBuilder.CreateIndex(
            name: "IX_Users_Email",
            table: "Users",
            column: "Email",
            unique: true,
            filter: "\"Email\" IS NOT NULL");

        migrationBuilder.CreateIndex(
            name: "IX_Users_GoogleSubjectId",
            table: "Users",
            column: "GoogleSubjectId",
            unique: true,
            filter: "\"GoogleSubjectId\" IS NOT NULL");
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(name: "IX_Users_GoogleSubjectId", table: "Users");
        migrationBuilder.DropIndex(name: "IX_Users_Email", table: "Users");
        migrationBuilder.DropColumn(name: "GoogleSubjectId", table: "Users");
        migrationBuilder.DropColumn(name: "PasswordHash", table: "Users");
        migrationBuilder.DropColumn(name: "Email", table: "Users");
    }
}

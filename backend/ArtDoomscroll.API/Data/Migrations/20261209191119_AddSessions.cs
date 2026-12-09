using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ArtDoomscroll.API.Data.Migrations;

/// <inheritdoc />
public partial class _20261209191119_AddSessions : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_RefreshTokens_UserId",
            table: "RefreshTokens");

        migrationBuilder.AddColumn<string>(
            name: "Client",
            table: "RefreshTokens",
            type: "character varying(16)",
            maxLength: 16,
            nullable: true);

        migrationBuilder.AddColumn<string>(
            name: "RevokedReason",
            table: "RefreshTokens",
            type: "character varying(32)",
            maxLength: 32,
            nullable: true);

        migrationBuilder.AddColumn<Guid>(
            name: "SessionId",
            table: "RefreshTokens",
            type: "uuid",
            nullable: false,
            defaultValueSql: "gen_random_uuid()");

        migrationBuilder.AddColumn<DateTime>(
            name: "SessionStartedAt",
            table: "RefreshTokens",
            type: "timestamp with time zone",
            nullable: false,
            defaultValueSql: "now()");

        migrationBuilder.AddColumn<string>(
            name: "UserAgent",
            table: "RefreshTokens",
            type: "character varying(512)",
            maxLength: 512,
            nullable: true);

        // Tokens from before sessions: each is a session of its own (SessionId got a random default above),
        // started when the token was issued.
        migrationBuilder.Sql("""UPDATE "RefreshTokens" SET "SessionStartedAt" = "CreatedAt";""");

        migrationBuilder.CreateIndex(
            name: "IX_RefreshTokens_UserId_SessionId",
            table: "RefreshTokens",
            columns: new[] { "UserId", "SessionId" });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_RefreshTokens_UserId_SessionId",
            table: "RefreshTokens");

        migrationBuilder.DropColumn(
            name: "Client",
            table: "RefreshTokens");

        migrationBuilder.DropColumn(
            name: "RevokedReason",
            table: "RefreshTokens");

        migrationBuilder.DropColumn(
            name: "SessionId",
            table: "RefreshTokens");

        migrationBuilder.DropColumn(
            name: "SessionStartedAt",
            table: "RefreshTokens");

        migrationBuilder.DropColumn(
            name: "UserAgent",
            table: "RefreshTokens");

        migrationBuilder.CreateIndex(
            name: "IX_RefreshTokens_UserId",
            table: "RefreshTokens",
            column: "UserId");
    }
}

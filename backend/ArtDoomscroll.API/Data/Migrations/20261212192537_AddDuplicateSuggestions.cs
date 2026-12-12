using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ArtDoomscroll.API.Data.Migrations;

/// <inheritdoc />
public partial class _20261212192537_AddDuplicateSuggestions : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "DuplicatesScanKey",
            table: "Users",
            type: "character varying(128)",
            maxLength: 128,
            nullable: true);

        migrationBuilder.CreateTable(
            name: "DuplicateSuggestions",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                UserId = table.Column<Guid>(type: "uuid", nullable: false),
                Kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                AId = table.Column<Guid>(type: "uuid", nullable: false),
                BId = table.Column<Guid>(type: "uuid", nullable: false),
                Score = table.Column<double>(type: "double precision", nullable: false),
                Reason = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                Decision = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: true),
                DecidedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_DuplicateSuggestions", x => x.Id);
                table.ForeignKey(
                    name: "FK_DuplicateSuggestions_Users_UserId",
                    column: x => x.UserId,
                    principalTable: "Users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_DuplicateSuggestions_UserId_Kind_AId_BId",
            table: "DuplicateSuggestions",
            columns: new[] { "UserId", "Kind", "AId", "BId" },
            unique: true);

        // The merge log of an account deleted before this key existed: deleted with it, as the policy says.
        migrationBuilder.Sql("""DELETE FROM "MergeLogs" m WHERE NOT EXISTS (SELECT 1 FROM "Users" u WHERE u."Id" = m."UserId")""");

        migrationBuilder.AddForeignKey(
            name: "FK_MergeLogs_Users_UserId",
            table: "MergeLogs",
            column: "UserId",
            principalTable: "Users",
            principalColumn: "Id",
            onDelete: ReferentialAction.Cascade);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropForeignKey(
            name: "FK_MergeLogs_Users_UserId",
            table: "MergeLogs");

        migrationBuilder.DropTable(
            name: "DuplicateSuggestions");

        migrationBuilder.DropColumn(
            name: "DuplicatesScanKey",
            table: "Users");
    }
}

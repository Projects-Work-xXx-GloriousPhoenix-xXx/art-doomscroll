using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ArtDoomscroll.API.Data.Migrations;

/// <inheritdoc />
public partial class _20261212153346_AddLibraryGroups : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<DateTime>(
            name: "PublishedAt",
            table: "Works",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<Guid>(
            name: "GroupId",
            table: "UserWorks",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<Guid>(
            name: "GroupId",
            table: "UserArtists",
            type: "uuid",
            nullable: true);

        migrationBuilder.CreateTable(
            name: "MergeLogs",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                UserId = table.Column<Guid>(type: "uuid", nullable: false),
                Kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                GroupId = table.Column<Guid>(type: "uuid", nullable: false),
                CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                UndoneAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                Items = table.Column<string>(type: "jsonb", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_MergeLogs", x => x.Id);
            });

        migrationBuilder.CreateIndex(
            name: "IX_UserWorks_UserId_GroupId",
            table: "UserWorks",
            columns: new[] { "UserId", "GroupId" });

        migrationBuilder.CreateIndex(
            name: "IX_UserArtists_UserId_GroupId",
            table: "UserArtists",
            columns: new[] { "UserId", "GroupId" });

        migrationBuilder.CreateIndex(
            name: "IX_MergeLogs_UserId_CreatedAt",
            table: "MergeLogs",
            columns: new[] { "UserId", "CreatedAt" });
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "MergeLogs");

        migrationBuilder.DropIndex(
            name: "IX_UserWorks_UserId_GroupId",
            table: "UserWorks");

        migrationBuilder.DropIndex(
            name: "IX_UserArtists_UserId_GroupId",
            table: "UserArtists");

        migrationBuilder.DropColumn(
            name: "PublishedAt",
            table: "Works");

        migrationBuilder.DropColumn(
            name: "GroupId",
            table: "UserWorks");

        migrationBuilder.DropColumn(
            name: "GroupId",
            table: "UserArtists");
    }
}

using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ArtDoomscroll.API.Data.Migrations;

/// <inheritdoc />
public partial class _20261213094638_ImageHashes : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<long>(
            name: "DHash",
            table: "Works",
            type: "bigint",
            nullable: true);

        migrationBuilder.AddColumn<DateTime>(
            name: "HashedAt",
            table: "Works",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<long>(
            name: "PHash",
            table: "Works",
            type: "bigint",
            nullable: true);

        migrationBuilder.CreateTable(
            name: "ImageMatches",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                AId = table.Column<Guid>(type: "uuid", nullable: false),
                BId = table.Column<Guid>(type: "uuid", nullable: false),
                PDistance = table.Column<int>(type: "integer", nullable: false),
                DDistance = table.Column<int>(type: "integer", nullable: false),
                CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_ImageMatches", x => x.Id);
                table.ForeignKey(
                    name: "FK_ImageMatches_Works_AId",
                    column: x => x.AId,
                    principalTable: "Works",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_ImageMatches_Works_BId",
                    column: x => x.BId,
                    principalTable: "Works",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_Works_NotHashed",
            table: "Works",
            column: "CreatedAt",
            filter: "\"HashedAt\" IS NULL");

        migrationBuilder.CreateIndex(
            name: "IX_ImageMatches_AId_BId",
            table: "ImageMatches",
            columns: new[] { "AId", "BId" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_ImageMatches_BId",
            table: "ImageMatches",
            column: "BId");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "ImageMatches");

        migrationBuilder.DropIndex(
            name: "IX_Works_NotHashed",
            table: "Works");

        migrationBuilder.DropColumn(
            name: "DHash",
            table: "Works");

        migrationBuilder.DropColumn(
            name: "HashedAt",
            table: "Works");

        migrationBuilder.DropColumn(
            name: "PHash",
            table: "Works");
    }
}

using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ArtDoomscroll.API.Data.Migrations;

/// <inheritdoc />
public partial class _20261224010711_UnavailableWorks : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<DateTime>(
            name: "PictureCheckAt",
            table: "Works",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<DateTime>(
            name: "PictureMissingSince",
            table: "Works",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<bool>(
            name: "PictureUnavailable",
            table: "Works",
            type: "boolean",
            nullable: false,
            defaultValue: false);

        migrationBuilder.AddColumn<DateTime>(
            name: "UnavailableKeptAt",
            table: "UserWorks",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.CreateIndex(
            name: "IX_Works_PictureCheckAt",
            table: "Works",
            column: "PictureCheckAt");

        migrationBuilder.CreateIndex(
            name: "IX_Works_Unavailable",
            table: "Works",
            column: "Id",
            filter: "\"PictureUnavailable\"");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_Works_PictureCheckAt",
            table: "Works");

        migrationBuilder.DropIndex(
            name: "IX_Works_Unavailable",
            table: "Works");

        migrationBuilder.DropColumn(
            name: "PictureCheckAt",
            table: "Works");

        migrationBuilder.DropColumn(
            name: "PictureMissingSince",
            table: "Works");

        migrationBuilder.DropColumn(
            name: "PictureUnavailable",
            table: "Works");

        migrationBuilder.DropColumn(
            name: "UnavailableKeptAt",
            table: "UserWorks");
    }
}

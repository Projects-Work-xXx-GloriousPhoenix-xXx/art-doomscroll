using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ArtDoomscroll.API.Data.Migrations;

/// <inheritdoc />
public partial class _20261213235509_ExtensionSettings : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "ExtensionSettings",
            table: "Users",
            type: "jsonb",
            nullable: true);

        migrationBuilder.AddColumn<DateTime>(
            name: "ExtensionSettingsUpdatedAt",
            table: "Users",
            type: "timestamp with time zone",
            nullable: true);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "ExtensionSettings",
            table: "Users");

        migrationBuilder.DropColumn(
            name: "ExtensionSettingsUpdatedAt",
            table: "Users");
    }
}

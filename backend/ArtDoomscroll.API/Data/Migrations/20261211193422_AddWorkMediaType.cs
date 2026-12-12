using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ArtDoomscroll.API.Data.Migrations;

/// <inheritdoc />
public partial class _20261211193422_AddWorkMediaType : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "MediaType",
            table: "Works",
            type: "character varying(32)",
            maxLength: 32,
            nullable: false,
            defaultValue: "Image"); // existing works are images (ugoira get Animation when saved again)
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "MediaType",
            table: "Works");
    }
}

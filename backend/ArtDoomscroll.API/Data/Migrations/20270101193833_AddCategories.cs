using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ArtDoomscroll.API.Data.Migrations;

/// <inheritdoc />
public partial class _20270101193833_AddCategories : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<DateTime>(
            name: "CategorizedAt",
            table: "Works",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.AddColumn<string[]>(
            name: "Tags",
            table: "Works",
            type: "text[]",
            nullable: true);

        migrationBuilder.AddColumn<DateTime>(
            name: "TagsCheckAt",
            table: "Works",
            type: "timestamp with time zone",
            nullable: true);

        migrationBuilder.CreateTable(
            name: "Categories",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                Name = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                Key = table.Column<string>(type: "character varying(256)", maxLength: 256, nullable: true),
                UserId = table.Column<Guid>(type: "uuid", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_Categories", x => x.Id);
                table.ForeignKey(
                    name: "FK_Categories_Users_UserId",
                    column: x => x.UserId,
                    principalTable: "Users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "TagNames",
            columns: table => new
            {
                Name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                CategoryId = table.Column<Guid>(type: "uuid", nullable: true),
                CheckedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_TagNames", x => x.Name);
                table.ForeignKey(
                    name: "FK_TagNames_Categories_CategoryId",
                    column: x => x.CategoryId,
                    principalTable: "Categories",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
            });

        migrationBuilder.CreateTable(
            name: "UserWorkCategories",
            columns: table => new
            {
                UserId = table.Column<Guid>(type: "uuid", nullable: false),
                WorkId = table.Column<Guid>(type: "uuid", nullable: false),
                CategoryId = table.Column<Guid>(type: "uuid", nullable: false),
                Removed = table.Column<bool>(type: "boolean", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_UserWorkCategories", x => new { x.UserId, x.WorkId, x.CategoryId });
                table.ForeignKey(
                    name: "FK_UserWorkCategories_Categories_CategoryId",
                    column: x => x.CategoryId,
                    principalTable: "Categories",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_UserWorkCategories_UserWorks_UserId_WorkId",
                    columns: x => new { x.UserId, x.WorkId },
                    principalTable: "UserWorks",
                    principalColumns: new[] { "UserId", "WorkId" },
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateTable(
            name: "WorkCategories",
            columns: table => new
            {
                WorkId = table.Column<Guid>(type: "uuid", nullable: false),
                CategoryId = table.Column<Guid>(type: "uuid", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_WorkCategories", x => new { x.WorkId, x.CategoryId });
                table.ForeignKey(
                    name: "FK_WorkCategories_Categories_CategoryId",
                    column: x => x.CategoryId,
                    principalTable: "Categories",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_WorkCategories_Works_WorkId",
                    column: x => x.WorkId,
                    principalTable: "Works",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_Works_NotCategorized",
            table: "Works",
            columns: new[] { "Platform", "CreatedAt" },
            filter: "\"CategorizedAt\" IS NULL");

        migrationBuilder.CreateIndex(
            name: "IX_Categories_Key",
            table: "Categories",
            column: "Key",
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_Categories_UserId_Name",
            table: "Categories",
            columns: new[] { "UserId", "Name" },
            unique: true,
            filter: "\"UserId\" IS NOT NULL");

        migrationBuilder.CreateIndex(
            name: "IX_TagNames_CategoryId",
            table: "TagNames",
            column: "CategoryId");

        migrationBuilder.CreateIndex(
            name: "IX_UserWorkCategories_CategoryId",
            table: "UserWorkCategories",
            column: "CategoryId");

        migrationBuilder.CreateIndex(
            name: "IX_WorkCategories_CategoryId",
            table: "WorkCategories",
            column: "CategoryId");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "TagNames");

        migrationBuilder.DropTable(
            name: "UserWorkCategories");

        migrationBuilder.DropTable(
            name: "WorkCategories");

        migrationBuilder.DropTable(
            name: "Categories");

        migrationBuilder.DropIndex(
            name: "IX_Works_NotCategorized",
            table: "Works");

        migrationBuilder.DropColumn(
            name: "CategorizedAt",
            table: "Works");

        migrationBuilder.DropColumn(
            name: "Tags",
            table: "Works");

        migrationBuilder.DropColumn(
            name: "TagsCheckAt",
            table: "Works");
    }
}

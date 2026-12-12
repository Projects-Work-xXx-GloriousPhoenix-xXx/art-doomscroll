using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ArtDoomscroll.API.Data.Migrations;

/// <inheritdoc />
public partial class _20261212224832_OneAdmin : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        // Admins given before there was one: none is kept; the one named by Admin:Email becomes it again at sign-in.
        migrationBuilder.Sql("""UPDATE "Users" SET "Role" = 'User' WHERE "Role" = 'Admin'""");

        migrationBuilder.CreateIndex(
            name: "IX_Users_OneAdmin",
            table: "Users",
            column: "Role",
            unique: true,
            filter: "\"Role\" = 'Admin'");
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropIndex(
            name: "IX_Users_OneAdmin",
            table: "Users");
    }
}

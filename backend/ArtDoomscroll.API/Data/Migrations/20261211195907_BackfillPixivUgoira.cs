using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ArtDoomscroll.API.Data.Migrations;

// Data only: Pixiv works saved before AddWorkMediaType are all Image. An ugoira's thumbnail has no page number in its
// file name (152859291_master1200.jpg, illustrations and manga: 152859291_p0_master1200.jpg), so those become
// Animation. Works saved later get their type from the extension (illustType).
/// <inheritdoc />
public partial class _20261211195907_BackfillPixivUgoira : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(UpdateSql("Animation", "Image"));
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql(UpdateSql("Image", "Animation"));
    }

    private static string UpdateSql(string to, string from) => $"""
        UPDATE "Works" SET "MediaType" = '{to}'
        WHERE "Platform" = 'Pixiv' AND "MediaType" = '{from}'
          AND "ThumbnailUrl" ~ '/[0-9]+_(master|square|custom)[0-9]+\.[a-z]+$';
        """;
}

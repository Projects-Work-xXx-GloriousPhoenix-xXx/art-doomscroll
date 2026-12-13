using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace ArtDoomscroll.API.Data.Migrations;

/// <inheritdoc />
public partial class _20261212230733_CatalogVotes : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<Guid>(
            name: "CatalogGroupId",
            table: "Works",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<Guid>(
            name: "CatalogMergeId",
            table: "MergeLogs",
            type: "uuid",
            nullable: true);

        migrationBuilder.AddColumn<Guid>(
            name: "CatalogGroupId",
            table: "Artists",
            type: "uuid",
            nullable: true);

        migrationBuilder.CreateTable(
            name: "CatalogMerges",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                PairId = table.Column<Guid>(type: "uuid", nullable: false),
                GroupId = table.Column<Guid>(type: "uuid", nullable: false),
                ById = table.Column<Guid>(type: "uuid", nullable: true),
                CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                UndoneAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                Items = table.Column<string>(type: "jsonb", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_CatalogMerges", x => x.Id);
                table.ForeignKey(
                    name: "FK_CatalogMerges_Users_ById",
                    column: x => x.ById,
                    principalTable: "Users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
            });

        migrationBuilder.CreateTable(
            name: "DuplicatePairs",
            columns: table => new
            {
                Id = table.Column<Guid>(type: "uuid", nullable: false),
                Kind = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                AId = table.Column<Guid>(type: "uuid", nullable: false),
                BId = table.Column<Guid>(type: "uuid", nullable: false),
                State = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                Reported = table.Column<bool>(type: "boolean", nullable: false),
                CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false),
                DecidedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: true),
                DecidedById = table.Column<Guid>(type: "uuid", nullable: true),
                CatalogMergeId = table.Column<Guid>(type: "uuid", nullable: true)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_DuplicatePairs", x => x.Id);
                table.ForeignKey(
                    name: "FK_DuplicatePairs_Users_DecidedById",
                    column: x => x.DecidedById,
                    principalTable: "Users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.SetNull);
            });

        migrationBuilder.CreateTable(
            name: "DuplicateVotes",
            columns: table => new
            {
                PairId = table.Column<Guid>(type: "uuid", nullable: false),
                UserId = table.Column<Guid>(type: "uuid", nullable: false),
                Yes = table.Column<bool>(type: "boolean", nullable: false),
                CreatedAt = table.Column<DateTime>(type: "timestamp with time zone", nullable: false)
            },
            constraints: table =>
            {
                table.PrimaryKey("PK_DuplicateVotes", x => new { x.PairId, x.UserId });
                table.ForeignKey(
                    name: "FK_DuplicateVotes_DuplicatePairs_PairId",
                    column: x => x.PairId,
                    principalTable: "DuplicatePairs",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
                table.ForeignKey(
                    name: "FK_DuplicateVotes_Users_UserId",
                    column: x => x.UserId,
                    principalTable: "Users",
                    principalColumn: "Id",
                    onDelete: ReferentialAction.Cascade);
            });

        migrationBuilder.CreateIndex(
            name: "IX_Works_CatalogGroupId",
            table: "Works",
            column: "CatalogGroupId");

        migrationBuilder.CreateIndex(
            name: "IX_MergeLogs_CatalogMergeId",
            table: "MergeLogs",
            column: "CatalogMergeId");

        migrationBuilder.CreateIndex(
            name: "IX_Artists_CatalogGroupId",
            table: "Artists",
            column: "CatalogGroupId");

        migrationBuilder.CreateIndex(
            name: "IX_CatalogMerges_ById",
            table: "CatalogMerges",
            column: "ById");

        migrationBuilder.CreateIndex(
            name: "IX_DuplicatePairs_DecidedById",
            table: "DuplicatePairs",
            column: "DecidedById");

        migrationBuilder.CreateIndex(
            name: "IX_DuplicatePairs_Kind_AId_BId",
            table: "DuplicatePairs",
            columns: new[] { "Kind", "AId", "BId" },
            unique: true);

        migrationBuilder.CreateIndex(
            name: "IX_DuplicatePairs_State_Reported",
            table: "DuplicatePairs",
            columns: new[] { "State", "Reported" });

        migrationBuilder.CreateIndex(
            name: "IX_DuplicateVotes_UserId",
            table: "DuplicateVotes",
            column: "UserId");

        // Votes from what libraries hold already (docs/duplicates.md, step 2): every merged entry with its group's main
        // is a yes of that user, reported (a merge by hand); a possible duplicate answered Not same is a no.
        migrationBuilder.Sql("""
            INSERT INTO "DuplicatePairs" ("Id", "Kind", "AId", "BId", "State", "Reported", "CreatedAt")
            SELECT gen_random_uuid(), x."Kind", x."AId", x."BId", 'Open', true, now()
            FROM (
                SELECT DISTINCT 'Work' AS "Kind", LEAST("WorkId", "GroupId") AS "AId", GREATEST("WorkId", "GroupId") AS "BId"
                FROM "UserWorks" WHERE "GroupId" IS NOT NULL
                UNION
                SELECT DISTINCT 'Artist', LEAST("ArtistId", "GroupId"), GREATEST("ArtistId", "GroupId")
                FROM "UserArtists" WHERE "GroupId" IS NOT NULL
            ) x
            ON CONFLICT ("Kind", "AId", "BId") DO NOTHING;

            INSERT INTO "DuplicatePairs" ("Id", "Kind", "AId", "BId", "State", "Reported", "CreatedAt")
            SELECT DISTINCT ON ("Kind", "AId", "BId") gen_random_uuid(), "Kind", "AId", "BId", 'Open', false, now()
            FROM "DuplicateSuggestions" WHERE "Decision" = 'NotSame'
            ON CONFLICT ("Kind", "AId", "BId") DO NOTHING;

            INSERT INTO "DuplicateVotes" ("PairId", "UserId", "Yes", "CreatedAt")
            SELECT p."Id", uw."UserId", true, now()
            FROM "UserWorks" uw
            JOIN "DuplicatePairs" p ON p."Kind" = 'Work'
                AND p."AId" = LEAST(uw."WorkId", uw."GroupId") AND p."BId" = GREATEST(uw."WorkId", uw."GroupId")
            WHERE uw."GroupId" IS NOT NULL
            ON CONFLICT DO NOTHING;

            INSERT INTO "DuplicateVotes" ("PairId", "UserId", "Yes", "CreatedAt")
            SELECT p."Id", ua."UserId", true, now()
            FROM "UserArtists" ua
            JOIN "DuplicatePairs" p ON p."Kind" = 'Artist'
                AND p."AId" = LEAST(ua."ArtistId", ua."GroupId") AND p."BId" = GREATEST(ua."ArtistId", ua."GroupId")
            WHERE ua."GroupId" IS NOT NULL
            ON CONFLICT DO NOTHING;

            INSERT INTO "DuplicateVotes" ("PairId", "UserId", "Yes", "CreatedAt")
            SELECT p."Id", s."UserId", false, now()
            FROM "DuplicateSuggestions" s
            JOIN "DuplicatePairs" p ON p."Kind" = s."Kind" AND p."AId" = s."AId" AND p."BId" = s."BId"
            WHERE s."Decision" = 'NotSame'
            ON CONFLICT DO NOTHING;
            """);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropTable(
            name: "CatalogMerges");

        migrationBuilder.DropTable(
            name: "DuplicateVotes");

        migrationBuilder.DropTable(
            name: "DuplicatePairs");

        migrationBuilder.DropIndex(
            name: "IX_Works_CatalogGroupId",
            table: "Works");

        migrationBuilder.DropIndex(
            name: "IX_MergeLogs_CatalogMergeId",
            table: "MergeLogs");

        migrationBuilder.DropIndex(
            name: "IX_Artists_CatalogGroupId",
            table: "Artists");

        migrationBuilder.DropColumn(
            name: "CatalogGroupId",
            table: "Works");

        migrationBuilder.DropColumn(
            name: "CatalogMergeId",
            table: "MergeLogs");

        migrationBuilder.DropColumn(
            name: "CatalogGroupId",
            table: "Artists");
    }
}

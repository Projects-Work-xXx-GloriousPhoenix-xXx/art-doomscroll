using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using Microsoft.EntityFrameworkCore;
using static ArtDoomscroll.API.Features.Categories.LibraryCategories;

namespace ArtDoomscroll.API.Features.Categories;

// Renames or deletes a category of my own; the works stay. The shared ones cannot be changed (404).
public static class OwnCategory
{
    public record RenameRequest(string? Name);

    public static void Map(IEndpointRouteBuilder app)
    {
        app.MapPatch("/categories/{id:guid}", Rename);
        app.MapDelete("/categories/{id:guid}", Delete);
    }

    private static async Task<IResult> Rename(Guid id, RenameRequest req, AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var name = ChangeWorkCategories.CleanName(req.Name);
        if (name is null || name.Length > ChangeWorkCategories.MaxNameLength)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["name"] = [name is null ? "Required field" : $"At most {ChangeWorkCategories.MaxNameLength} characters"],
            });
        }
        var userId = currentUser.UserId;
        var category = await db.Categories.FirstOrDefaultAsync(c => c.Id == id && c.UserId == userId, ct);
        if (category is null) return NotFound();
        var lower = name.ToLower();
        if (await db.Categories.AnyAsync(c => c.UserId == userId && c.Id != id && c.Name.ToLower() == lower, ct))
        {
            return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "Name taken",
                detail: "You already have a category with this name.");
        }
        category.Name = name;
        await db.SaveChangesAsync(ct);
        return Results.Ok(new CategoryDto(category.Id, category.Name, category.Kind));
    }

    private static async Task<IResult> Delete(Guid id, AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var userId = currentUser.UserId;
        return await db.Categories.Where(c => c.Id == id && c.UserId == userId).ExecuteDeleteAsync(ct) == 0
            ? NotFound()
            : Results.NoContent();
    }

    private static IResult NotFound() => Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "Category not found",
        detail: "You have no category of your own with this id.");
}

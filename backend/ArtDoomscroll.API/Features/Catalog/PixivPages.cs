using System.Text.RegularExpressions;

namespace ArtDoomscroll.API.Features.Catalog;

// Pixiv picture links by page (docs/duplicates.md, step 3): …/img-master/img/2022/11/18/21/08/39/102896948_p0_master1200.jpg,
// with or without a size in front (/c/540x540_70/). The pages of a work differ only in the number.
public static partial class PixivPages
{
    [GeneratedRegex(@"^(https://i\.pximg\.net/.*/\d+_p)(\d+)(_\w+\.\w+)$")]
    private static partial Regex Page();

    // The link of another page; null if the link has no page number (another site, an animation).
    public static string? At(string? url, int page) =>
        url is not null && Page().Match(url) is { Success: true } m ? $"{m.Groups[1].Value}{page}{m.Groups[3].Value}" : null;

    // The thumbnail kept is a later page of the same picture link (the first page is blank): a re-save, which sends the
    // first page, does not bring the blank one back.
    public static bool IsLaterPageOf(string? kept, string? sent)
    {
        // Only the first page can have the author's crop.
        var first = ImageHashWorker.WholePicture(sent) ?? sent;
        return first is not null && kept != first && At(first, 0) == first && At(kept, 0) == first;
    }
}

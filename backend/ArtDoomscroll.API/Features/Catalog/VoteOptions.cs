namespace ArtDoomscroll.API.Features.Catalog;

// When the votes on a pair decide it (docs/duplicates.md, Votes). Settings, not constants: tuned once there are real
// votes ("Votes" in appsettings.json). Artists need ArtistFactor times as many: a merge moves all their works.
public sealed class VoteOptions
{
    public const string SectionName = "Votes";

    // Merged when no = 0 and yes ≥ Unanimous, or yes + no ≥ Many and yes ≥ Share of them; rejected the mirror way.
    public int Unanimous { get; init; } = 5;
    public int Many { get; init; } = 10;
    public double Share { get; init; } = 0.9;
    // Disputed (the review queue) once yes + no ≥ this with both above 0.
    public int Disputed { get; init; } = 5;
    public int ArtistFactor { get; init; } = 2;

    public string Decide(string kind, int yes, int no)
    {
        var f = kind == Entities.MergeKind.Artist ? ArtistFactor : 1;
        var total = yes + no;
        if (no == 0 && yes >= Unanimous * f || total >= Many * f && yes >= Share * total) return Entities.PairState.Merged;
        if (yes == 0 && no >= Unanimous * f || total >= Many * f && no >= Share * total) return Entities.PairState.Rejected;
        if (total >= Disputed * f && yes > 0 && no > 0) return Entities.PairState.Disputed;
        return Entities.PairState.Open;
    }
}

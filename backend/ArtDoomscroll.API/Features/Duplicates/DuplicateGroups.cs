namespace ArtDoomscroll.API.Features.Duplicates;

// Pending pairs put together (docs/duplicates.md, Groups): A like B and B like C are one group of three, even if A and
// C do not look alike, so the page asks about them once.
public static class DuplicateGroups
{
    // Groups of pairs that share an entry, in the order of their first pair (pairs come best first).
    public static List<List<T>> Of<T>(IReadOnlyList<T> pairs, Func<T, (Guid A, Guid B)> ends)
    {
        var parent = new Dictionary<Guid, Guid>();
        Guid Root(Guid id)
        {
            while (parent.TryGetValue(id, out var up) && up != id) id = up;
            return id;
        }
        foreach (var pair in pairs)
        {
            var (a, b) = ends(pair);
            var (ra, rb) = (Root(a), Root(b));
            if (ra != rb) parent[ra] = rb;
        }
        return [.. pairs.GroupBy(p => Root(ends(p).A)).Select(g => g.ToList())];
    }
}

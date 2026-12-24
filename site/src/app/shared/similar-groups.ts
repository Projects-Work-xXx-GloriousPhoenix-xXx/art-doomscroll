// Groups of similar works or artists with ticks (Possible duplicates, Moderation): items joined by pairs.
export interface Pair {
    aId: string;
    bId: string;
}

// Ticked from the start: the largest set of the open items joined by the pairs that speak for "the same".
export function largestSet(open: ReadonlySet<string>, pairs: Pair[]): ReadonlySet<string> {
    const sets: Set<string>[] = [];
    for (const { aId, bId } of pairs.filter((p) => open.has(p.aId) && open.has(p.bId))) {
        const joined = new Set([aId, bId]);
        for (let i = sets.length - 1; i >= 0; i--) {
            if (!sets[i].has(aId) && !sets[i].has(bId)) continue;
            for (const id of sets.splice(i, 1)[0]) joined.add(id);
        }
        sets.push(joined);
    }
    return sets.reduce<Set<string>>((best, s) => (s.size > best.size ? s : best), new Set());
}

// What is still asked about after an answer: same became one, the others are apart from them; those stay only where a
// pair joins two of them. same empty: none are the same, nothing is left.
export function stillOpen(open: ReadonlySet<string>, same: string[], pairs: Pair[]): ReadonlySet<string> {
    const rest = new Set(same.length ? [...open].filter((id) => !same.includes(id)) : []);
    return new Set(pairs.filter((p) => rest.has(p.aId) && rest.has(p.bId)).flatMap((p) => [p.aId, p.bId]));
}

export function toggled(ticked: ReadonlySet<string>, id: string): ReadonlySet<string> {
    const next = new Set(ticked);
    if (!next.delete(id)) next.add(id);
    return next;
}

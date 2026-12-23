import { Artist, DuplicateGroup, DuplicatePair, DuplicateAnswer, Work } from '../../core/api.models';

export type Item = Work | Artist;

// One group of possible duplicates on the page and how far its answer is. A group can take several answers: A = B
// first, then whether C = D. The functions are pure; the page keeps the cards in a signal.
export interface Card {
    key: string;
    kind: 'Work' | 'Artist';
    items: Item[];
    pairs: DuplicatePair[];
    // Still asked about, and those of them ticked as the same.
    open: ReadonlySet<string>;
    ticked: ReadonlySet<string>;
    // Merged on this page: the item that stands for them → all of their ids.
    merged: ReadonlyMap<string, string[]>;
    // To undo, the last first.
    answers: DuplicateAnswer[];
}

export function toCard(kind: Card['kind'], group: DuplicateGroup<Item>): Card {
    const open = new Set(group.items.map((i) => i.id));
    return {
        key: group.items.map((i) => i.id).join(),
        kind, items: group.items, pairs: group.pairs, open, ticked: likely(open, group.pairs), merged: new Map(), answers: [],
    };
}

// Ticked from the start: the largest set joined by certain pairs (score 1: the same picture, handle or title). The
// rest only look similar, and there the wrong ones are.
function likely(open: ReadonlySet<string>, pairs: DuplicatePair[]): ReadonlySet<string> {
    const sets: Set<string>[] = [];
    for (const { aId, bId } of pairs.filter((p) => p.score >= 1 && open.has(p.aId) && open.has(p.bId))) {
        const joined = new Set([aId, bId]);
        for (let i = sets.length - 1; i >= 0; i--) {
            if (!sets[i].has(aId) && !sets[i].has(bId)) continue;
            for (const id of sets.splice(i, 1)[0]) joined.add(id);
        }
        sets.push(joined);
    }
    return sets.reduce<Set<string>>((best, s) => (s.size > best.size ? s : best), new Set());
}

export function toggle(card: Card, id: string): Card {
    const ticked = new Set(card.ticked);
    if (!ticked.delete(id)) ticked.add(id);
    return { ...card, ticked };
}

// After an answer. same: merged into one now; empty: none of the open ones are the same. What is left is asked about
// only where the server sees a pair in it.
export function answered(card: Card, same: string[], answer: DuplicateAnswer): Card {
    const rest = new Set(same.length ? [...card.open].filter((id) => !same.includes(id)) : []);
    const open = new Set(card.pairs.filter((p) => rest.has(p.aId) && rest.has(p.bId)).flatMap((p) => [p.aId, p.bId]));
    const merged = new Map(card.merged);
    // The new main can be a copy inside an item merged before, which is not an item here: then the first one.
    const main = answer.merge?.groupId;
    if (main) merged.set(same.includes(main) ? main : same[0], same);
    return { ...card, open, ticked: likely(open, card.pairs), merged, answers: [...card.answers, answer] };
}

// What the card shows: a merged one once, as its main with every copy's links.
export function shownItems(card: Card): Item[] {
    const inside = [...card.merged.values()].flat();
    const find = (id: string) => card.items.find((i) => i.id === id);
    const merged = [...card.merged].flatMap(([main, ids]): Item[] => {
        const all = [main, ...ids.filter((id) => id !== main)].map(find).filter((i): i is Item => !!i);
        const item = all[0];
        if (!item) return [];
        return card.kind === 'Work'
            ? [{ ...(item as Work), sources: (all as Work[]).flatMap((w) => w.sources) }]
            : [{ ...(item as Artist), profiles: (all as Artist[]).flatMap((a) => a.profiles), workCount: (all as Artist[]).reduce((n, a) => n + a.workCount, 0) }];
    });
    return [...merged, ...card.items.filter((i) => !inside.includes(i.id))];
}

// Why an item is in the group: its best pair (pairs come best first).
export function reasonOf(card: Card, id: string): string {
    return card.pairs.find((p) => p.aId === id || p.bId === id)?.reason ?? '';
}

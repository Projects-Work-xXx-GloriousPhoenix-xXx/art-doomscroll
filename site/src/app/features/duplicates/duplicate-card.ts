import { Artist, DuplicateGroup, DuplicatePair, DuplicateAnswer, Work } from '../../core/api.models';
import { largestSet, stillOpen, toggled } from '../../shared/similar-groups';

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

// Certain pairs (score 1: the same picture, handle or title). The rest only look similar, and there the wrong ones are.
function likely(open: ReadonlySet<string>, pairs: DuplicatePair[]): ReadonlySet<string> {
    return largestSet(open, pairs.filter((p) => p.score >= 1));
}

export function toggle(card: Card, id: string): Card {
    return { ...card, ticked: toggled(card.ticked, id) };
}

// After an answer. same: merged into one now; empty: none of the open ones are the same. What is left is asked about
// only where the server sees a pair in it.
export function answered(card: Card, same: string[], answer: DuplicateAnswer): Card {
    const open = stillOpen(card.open, same, card.pairs);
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

// Pairs of artists suggested (also) for their works: "2 works in common", "A work in common · same name".
export function commonPairs(card: Card): DuplicatePair[] {
    return card.kind === 'Artist' ? card.pairs.filter((p) => /works? in common/i.test(p.reason)) : [];
}

// Why an item is in the group: its best pair (pairs come best first).
export function reasonOf(card: Card, id: string): string {
    return card.pairs.find((p) => p.aId === id || p.bId === id)?.reason ?? '';
}

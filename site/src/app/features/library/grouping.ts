import { Category, Work } from '../../core/api.models';

// Library grouping (?group=): the API sorts so that a group's works come together, the page splits them into groups.
export type Grouping = 'none' | 'added' | 'changed' | 'artist' | 'platform' | 'category';

export const GROUPINGS: { value: Grouping; label: string; title: string }[] = [
    { value: 'none', label: 'None', title: 'No groups' },
    { value: 'added', label: 'Added', title: 'By the day the work was added' },
    { value: 'changed', label: 'Changed', title: 'By the day of the last status change (when liked, on the Liked tab)' },
    { value: 'artist', label: 'Artist', title: 'By artist, A to Z' },
    { value: 'platform', label: 'Platform', title: 'By platform (a merged work: its main source), newest first' },
    { value: 'category', label: 'Category', title: 'By category: my own, characters, series. A work with several is under its first' },
];

export function toGrouping(value: string | undefined | null): Grouping | null {
    return GROUPINGS.some((g) => g.value === value) ? (value as Grouping) : null;
}

// The API's WorkSort for a grouping.
export function sortFor(group: Grouping): string {
    return group === 'changed' ? 'Updated' : group === 'artist' ? 'Artist' : group === 'platform' ? 'Platform' : group === 'category' ? 'Category' : 'Newest';
}

export interface WorkGroup {
    key: string;
    // A day (local yyyy-mm-dd), the artist, the platform or the category of the group; none of them: no category.
    day: string | null;
    artist: Work['artist'] | null;
    platform: string | null;
    category: Category | null;
    // Began on the previous page.
    continued: boolean;
    works: Work[];
}

// Consecutive works with the same key form a group. before: the previous page's last work, if any.
export function groupWorks(works: Work[], group: Exclude<Grouping, 'none'>, before: Work | null): WorkGroup[] {
    const keyOf = (w: Work) =>
        group === 'artist' ? w.artist.id
            : group === 'platform' ? w.platform
                : group === 'category' ? (w.categories[0]?.id ?? 'none')
                    : localDay(group === 'changed' ? w.updatedAt : w.addedAt);
    const groups: WorkGroup[] = [];
    for (const work of works) {
        const key = keyOf(work);
        const last = groups.at(-1);
        if (last?.key === key) {
            last.works.push(work);
            continue;
        }
        groups.push({
            key,
            day: group === 'added' || group === 'changed' ? key : null,
            artist: group === 'artist' ? work.artist : null,
            platform: group === 'platform' ? work.platform : null,
            category: group === 'category' ? (work.categories[0] ?? null) : null,
            continued: groups.length === 0 && before !== null && keyOf(before) === key,
            works: [work],
        });
    }
    return groups;
}

// "Today", "Yesterday", or null for an older day (the template formats it).
export function relativeDay(day: string): string | null {
    const today = new Date();
    if (day === localDay(today.toISOString())) return 'Today';
    today.setDate(today.getDate() - 1);
    if (day === localDay(today.toISOString())) return 'Yesterday';
    return null;
}

// The local calendar day of an ISO time, yyyy-mm-dd.
function localDay(iso: string): string {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// The page buttons to show: numbers, and null for a gap ("…").
//
// Always the first and the last page, and the current one with `around` pages on each side. Near an edge the strip
// keeps its length (1 2 3 4 … 10 rather than 1 2 … 10). A gap that would hide a single page shows that page instead.
//
//   total 10:  current 1 → 1 2 3 4 … 10    current 5 → 1 … 4 5 6 … 10    current 10 → 1 … 7 8 9 10
//   total 5:   1 2 3 4 5 (no gaps)
export function pageItems(current: number, total: number, around = 1): (number | null)[] {
    if (total <= 1) return [];

    const edge = 2 + around * 2; // pages shown next to the first or last when the current one is near it
    const pages = new Set<number>([1, total]);
    for (let p = current - around; p <= current + around; p++) pages.add(p);
    if (current <= edge - 1) for (let p = 2; p <= edge; p++) pages.add(p);
    if (current >= total - edge + 2) for (let p = total - edge + 1; p < total; p++) pages.add(p);

    const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
    const items: (number | null)[] = [];
    let previous: number | null = null;
    for (const p of sorted) {
        if (previous !== null && p - previous === 2) items.push(previous + 1);
        else if (previous !== null && p - previous > 2) items.push(null);
        items.push(p);
        previous = p;
    }
    return items;
}

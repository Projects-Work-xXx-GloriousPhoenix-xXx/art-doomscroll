import { computed, signal } from '@angular/core';

// Bulk actions on the Library and Artists pages: Select turns it on; a click on a tile (row) then picks it instead
// of opening it, Shift+click picks the range from the last click on the same page. The picked items are kept by
// id across pages, tabs and searches until an action or Done.
export class Selection<T extends { id: string }> {
    readonly active = signal(false);
    readonly items = signal<ReadonlyMap<string, T>>(new Map());
    readonly count = computed(() => this.items().size);
    private anchor: string | null = null;

    start(): void {
        this.active.set(true);
    }

    stop(): void {
        this.active.set(false);
        this.clear();
    }

    clear(): void {
        this.items.set(new Map());
        this.anchor = null;
    }

    has(id: string): boolean {
        return this.items().has(id);
    }

    ids(): string[] {
        return [...this.items().keys()];
    }

    // shown: the items on screen in their order, for Shift+click ranges.
    toggle(item: T, shift: boolean, shown: readonly T[]): void {
        const from = shift && this.anchor ? shown.findIndex((x) => x.id === this.anchor) : -1;
        const to = shown.findIndex((x) => x.id === item.id);
        if (from >= 0 && to >= 0) {
            // A range takes the state of the anchor: picking adds the range, unpicking removes it.
            const pick = this.has(this.anchor!);
            const [a, b] = from < to ? [from, to] : [to, from];
            this.items.update((m) => {
                const next = new Map(m);
                for (const x of shown.slice(a, b + 1)) {
                    if (pick) next.set(x.id, x);
                    else next.delete(x.id);
                }
                return next;
            });
        } else {
            this.items.update((m) => {
                const next = new Map(m);
                if (next.has(item.id)) next.delete(item.id);
                else next.set(item.id, item);
                return next;
            });
        }
        this.anchor = item.id;
    }

    // Every item on screen; when all are picked already, none of them.
    togglePage(shown: readonly T[]): void {
        const all = shown.length > 0 && shown.every((x) => this.has(x.id));
        this.items.update((m) => {
            const next = new Map(m);
            for (const x of shown) {
                if (all) next.delete(x.id);
                else next.set(x.id, x);
            }
            return next;
        });
    }

    allOf(shown: readonly T[]): boolean {
        return shown.length > 0 && shown.every((x) => this.has(x.id));
    }
}

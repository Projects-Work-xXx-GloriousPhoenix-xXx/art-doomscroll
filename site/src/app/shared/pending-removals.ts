import { DestroyRef, signal } from '@angular/core';

// Removal with Undo, as in the extension and Clear library: the item is marked at once, the DELETE goes after
// UNDO_MS. Undo within that time sends nothing. Leaving the page (another route) sends the pending removals at once;
// closing or reloading the tab asks first (hasPending, from a beforeunload handler).
// A bulk removal (scheduleMany) is one batch with one request: Undo on any of its items undoes the whole batch.
export const UNDO_MS = 8000;

interface Batch {
    timer: ReturnType<typeof setTimeout>;
    commit: () => Promise<void>;
    ids: string[];
}

export class PendingRemovals {
    private readonly batches = new Map<string, Batch>();
    private nextBulk = 0;
    // Ids being removed, for the template (dimmed tile, Undo button).
    readonly ids = signal<ReadonlySet<string>>(new Set());
    // Bulk removals still waiting, for a notice with their size (items may be on other pages).
    readonly bulk = signal<{ key: string; count: number }[]>([]);

    constructor(destroyRef: DestroyRef) {
        destroyRef.onDestroy(() => this.flush());
    }

    has(id: string): boolean {
        return this.ids().has(id);
    }

    hasPending(): boolean {
        return this.batches.size > 0;
    }

    // commit: the DELETE and what follows it; its errors are the caller's to handle.
    schedule(id: string, commit: () => Promise<void>): void {
        if (this.has(id)) return;
        this.add(id, [id], commit);
    }

    // Many items, one commit (one request). Items already being removed are left to their own removal.
    scheduleMany(ids: string[], commit: (ids: string[]) => Promise<void>): void {
        const fresh = ids.filter((id) => !this.has(id));
        if (fresh.length === 0) return;
        const key = `bulk:${this.nextBulk++}`;
        this.add(key, fresh, () => commit(fresh));
        this.bulk.update((b) => [...b, { key, count: fresh.length }]);
    }

    // Undoes the removal the item is part of (its whole batch).
    undo(id: string): void {
        const key = this.keyOf(id);
        if (key === undefined) return;
        clearTimeout(this.batches.get(key)!.timer);
        this.end(key);
    }

    undoBulk(key: string): void {
        const batch = this.batches.get(key);
        if (!batch) return;
        clearTimeout(batch.timer);
        this.end(key);
    }

    // Ctrl/Cmd+Z: the latest removal still waiting (a Map keeps insertion order). False when there is none.
    undoLast(): boolean {
        const last = [...this.batches.keys()].at(-1);
        if (last === undefined) return false;
        this.undoBulk(last);
        return true;
    }

    private add(key: string, ids: string[], commit: () => Promise<void>): void {
        const timer = setTimeout(() => void this.run(key), UNDO_MS);
        this.batches.set(key, { timer, commit, ids });
        this.ids.update((s) => {
            const next = new Set(s);
            for (const id of ids) next.add(id);
            return next;
        });
    }

    private keyOf(id: string): string | undefined {
        for (const [key, batch] of this.batches) if (batch.ids.includes(id)) return key;
        return undefined;
    }

    private flush(): void {
        for (const key of [...this.batches.keys()]) void this.run(key);
    }

    private async run(key: string): Promise<void> {
        const batch = this.batches.get(key);
        if (!batch) return;
        clearTimeout(batch.timer);
        try {
            await batch.commit();
        } finally {
            this.end(key);
        }
    }

    private end(key: string): void {
        const batch = this.batches.get(key);
        if (!batch) return;
        this.batches.delete(key);
        this.ids.update((s) => {
            const next = new Set(s);
            for (const id of batch.ids) next.delete(id);
            return next;
        });
        this.bulk.update((b) => b.filter((x) => x.key !== key));
    }
}

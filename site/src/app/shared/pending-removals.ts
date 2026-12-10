import { DestroyRef, signal } from '@angular/core';

// Removal with Undo, as in the extension and Clear library: the item is marked at once, the DELETE goes after
// UNDO_MS. Undo within that time sends nothing. Leaving the page (another route) sends the pending removals at once;
// closing or reloading the tab asks first (hasPending, from a beforeunload handler).
export const UNDO_MS = 8000;

export class PendingRemovals {
    private readonly timers = new Map<string, { timer: ReturnType<typeof setTimeout>; commit: () => Promise<void> }>();
    // Ids being removed, for the template (dimmed tile, Undo button).
    readonly ids = signal<ReadonlySet<string>>(new Set());

    constructor(destroyRef: DestroyRef) {
        destroyRef.onDestroy(() => this.flush());
    }

    has(id: string): boolean {
        return this.ids().has(id);
    }

    hasPending(): boolean {
        return this.timers.size > 0;
    }

    // commit: the DELETE and what follows it; its errors are the caller's to handle.
    schedule(id: string, commit: () => Promise<void>): void {
        if (this.timers.has(id)) return;
        const timer = setTimeout(() => void this.run(id), UNDO_MS);
        this.timers.set(id, { timer, commit });
        this.ids.update((s) => new Set(s).add(id));
    }

    undo(id: string): void {
        const entry = this.timers.get(id);
        if (!entry) return;
        clearTimeout(entry.timer);
        this.forget(id);
    }

    // Ctrl/Cmd+Z: the latest removal still waiting (a Map keeps insertion order). False when there is none.
    undoLast(): boolean {
        const last = [...this.timers.keys()].at(-1);
        if (last === undefined) return false;
        this.undo(last);
        return true;
    }

    private flush(): void {
        for (const id of [...this.timers.keys()]) void this.run(id);
    }

    private async run(id: string): Promise<void> {
        const entry = this.timers.get(id);
        if (!entry) return;
        clearTimeout(entry.timer);
        this.timers.delete(id);
        try {
            await entry.commit();
        } finally {
            this.ids.update((s) => {
                const next = new Set(s);
                next.delete(id);
                return next;
            });
        }
    }

    private forget(id: string): void {
        this.timers.delete(id);
        this.ids.update((s) => {
            const next = new Set(s);
            next.delete(id);
            return next;
        });
    }
}

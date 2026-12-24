import { DatePipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Work } from '../../core/api.models';
import { ConflictCount, DuplicateCount, UnavailableCount } from '../../core/conflict-count';
import { LibraryApi } from '../../core/library-api';
import { onTabVisible } from '../../shared/on-tab-visible';
import { PendingRemovals, UNDO_MS } from '../../shared/pending-removals';
import { Selection } from '../../shared/selection';
import { SourceIconsComponent } from '../../shared/source-icons/source-icons.component';
import { workLinks } from '../../shared/source-icons/work-links';

// Works whose picture is gone from its site (docs/unavailable.md): Keep leaves them in the library and stops asking,
// Remove takes them out. The link to this page is in the top bar only while there are some.
@Component({
    selector: 'app-unavailable',
    imports: [DatePipe, RouterLink, SourceIconsComponent],
    templateUrl: './unavailable.component.html',
    styleUrl: './unavailable.component.scss',
    host: { '(window:beforeunload)': 'warnIfRemovalPending($event)' },
})
export default class UnavailableComponent {
    private readonly api = inject(LibraryApi);
    private readonly count = inject(UnavailableCount);
    private readonly duplicates = inject(DuplicateCount);
    private readonly conflicts = inject(ConflictCount);

    protected readonly undoSeconds = UNDO_MS / 1000;
    protected readonly works = signal<Work[] | null>(null);
    protected readonly error = signal<string | null>(null);
    protected readonly removals = new PendingRemovals(inject(DestroyRef));
    protected readonly selection = new Selection<Work>();
    protected readonly sourceLinks = workLinks;
    // The last Keep, with its Undo.
    protected readonly kept = signal<Work[]>([]);
    // Those not being removed right now.
    protected readonly open = computed(() => (this.works() ?? []).filter((w) => !this.removals.ids().has(w.id)));

    constructor() {
        void this.load();
        // Kept, removed or saved again elsewhere: load again when the tab comes back.
        onTabVisible(() => void this.load());
    }

    private async load(): Promise<void> {
        try {
            const works = await this.api.unavailable();
            this.set(works);
            const ids = new Set(works.map((w) => w.id));
            this.selection.items.update((m) => new Map([...m].filter(([id]) => ids.has(id))));
        } catch {
            this.error.set("Couldn't load the unavailable works. Reload the page.");
        }
    }

    protected async keep(works: Work[]): Promise<void> {
        if (works.length === 0) return;
        this.error.set(null);
        const before = this.works() ?? [];
        this.drop(works);
        try {
            await this.api.keepUnavailable(works.map((w) => w.id), true);
            this.kept.set(works);
        } catch {
            this.set(before);
            this.error.set(`Couldn't keep ${label(works)}. Try again.`);
        }
    }

    protected async undoKeep(): Promise<void> {
        const works = this.kept();
        this.kept.set([]);
        try {
            await this.api.keepUnavailable(works.map((w) => w.id), false);
            await this.load();
        } catch {
            this.kept.set(works);
            this.error.set("Couldn't undo. Try again.");
        }
    }

    // One request for all of them, after the usual Undo time.
    protected remove(works: Work[]): void {
        this.error.set(null);
        this.selection.items.update((m) => new Map([...m].filter(([id]) => !works.some((w) => w.id === id))));
        this.removals.scheduleMany(works.map((w) => w.id), async (ids) => {
            try {
                await this.api.deleteWorks(ids);
                this.drop(works);
                void this.duplicates.refresh();
                void this.conflicts.refresh();
            } catch {
                this.error.set(`Couldn't remove ${label(works)}. Try again.`);
            }
        });
    }

    protected picked(): Work[] {
        return this.open().filter((w) => this.selection.has(w.id));
    }

    protected warnIfRemovalPending(e: BeforeUnloadEvent): void {
        if (this.removals.hasPending()) e.preventDefault();
    }

    private drop(works: Work[]): void {
        const ids = new Set(works.map((w) => w.id));
        this.set((this.works() ?? []).filter((w) => !ids.has(w.id)));
        this.selection.items.update((m) => new Map([...m].filter(([id]) => !ids.has(id))));
    }

    private set(works: Work[]): void {
        this.works.set(works);
        this.count.count.set(works.length);
    }
}

function label(works: Work[]): string {
    return works.length === 1 ? `“${works[0].title ?? 'Untitled'}”` : `${works.length} works`;
}

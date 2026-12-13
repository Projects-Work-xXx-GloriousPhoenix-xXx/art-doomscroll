import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ARTIST_STATUSES, Artist, ArtistStatus, Conflicts, WORK_STATUSES, Work, WorkStatus } from '../../core/api.models';
import { ConflictCount } from '../../core/conflict-count';
import { LibraryApi } from '../../core/library-api';
import { onTabVisible } from '../../shared/on-tab-visible';
import { ProxiedImagePipe } from '../../shared/proxied-image.pipe';

// Merged works and artists whose sources had different statuses (docs/duplicates.md, Conflicts): each source with
// its status; choosing one sets it on the whole merged item, which then leaves the list. The link to this page is in
// the top bar only while there are some.
@Component({
    selector: 'app-conflicts',
    imports: [ProxiedImagePipe, RouterLink],
    templateUrl: './conflicts.component.html',
    styleUrl: './conflicts.component.scss',
})
export default class ConflictsComponent {
    private readonly api = inject(LibraryApi);
    private readonly count = inject(ConflictCount);

    protected readonly workStatuses = WORK_STATUSES;
    protected readonly artistStatuses = ARTIST_STATUSES;
    protected readonly data = signal<Conflicts | null>(null);
    protected readonly error = signal<string | null>(null);

    constructor() {
        void this.load();
        // Statuses changed elsewhere (another tab, the extension): load again when the tab comes back.
        onTabVisible(() => void this.load());
    }

    private async load(): Promise<void> {
        try {
            const data = await this.api.conflicts();
            this.data.set(data);
            this.count.count.set(data.works.length + data.artists.length);
        } catch {
            this.error.set("Couldn't load the conflicts. Reload the page.");
        }
    }

    protected async pickWork(work: Work, status: WorkStatus): Promise<void> {
        this.error.set(null);
        try {
            await this.api.setWorkStatus(work.id, status);
            this.drop((d) => ({ ...d, works: d.works.filter((w) => w.id !== work.id) }));
        } catch {
            this.error.set(`Couldn't change “${work.title ?? 'Untitled'}”. Try again.`);
        }
    }

    protected async pickArtist(artist: Artist, status: ArtistStatus): Promise<void> {
        this.error.set(null);
        try {
            await this.api.setArtistStatus(artist.id, status);
            this.drop((d) => ({ ...d, artists: d.artists.filter((a) => a.id !== artist.id) }));
        } catch {
            this.error.set(`Couldn't change ${artist.displayName}. Try again.`);
        }
    }

    // Statuses the sources have, to mark them on the buttons.
    protected has(sources: { status: string }[], status: string): boolean {
        return sources.some((s) => s.status === status);
    }

    private drop(update: (d: Conflicts) => Conflicts): void {
        const d = this.data();
        if (!d) return;
        const next = update(d);
        this.data.set(next);
        this.count.count.set(next.works.length + next.artists.length);
    }
}

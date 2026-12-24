import { Injectable, inject, signal } from '@angular/core';
import { AdminApi } from './admin-api';
import { LibraryApi } from './library-api';

// How many merged works and artists have differing statuses: the Conflicts link in the top bar shows only while
// there are some (docs/duplicates.md). Refreshed on start and after anything that can change it (a merge, a status).
@Injectable({ providedIn: 'root' })
export class ConflictCount {
    private readonly api = inject(LibraryApi);
    readonly count = signal(0);

    async refresh(): Promise<void> {
        try {
            const { works, artists } = await this.api.conflicts();
            this.count.set(works.length + artists.length);
        } catch {
            // Offline or signed out: keep the last count.
        }
    }
}

// How many possible duplicates wait for an answer: the Duplicates link in the top bar shows only while there are
// some. The server scans the library when it changed, so this also finds pairs among works just saved. The works and
// artists in those pairs get a "Duplicate?" mark on their tiles.
@Injectable({ providedIn: 'root' })
export class DuplicateCount {
    private readonly api = inject(LibraryApi);
    readonly count = signal(0);
    readonly works = signal<ReadonlySet<string>>(new Set());
    readonly artists = signal<ReadonlySet<string>>(new Set());

    async refresh(): Promise<void> {
        try {
            const { count, works, artists } = await this.api.duplicateCount();
            this.count.set(count);
            this.works.set(new Set(works));
            this.artists.set(new Set(artists));
        } catch {
            // Offline or signed out: keep the last count.
        }
    }
}

// How many works have lost their picture and wait for Keep or Remove: the Unavailable link shows only while there are
// some (docs/unavailable.md).
@Injectable({ providedIn: 'root' })
export class UnavailableCount {
    private readonly api = inject(LibraryApi);
    readonly count = signal(0);

    async refresh(): Promise<void> {
        try {
            this.count.set(await this.api.unavailableCount());
        } catch {
            // Offline or signed out: keep the last count.
        }
    }
}

// The review queue's size for moderators: the Moderation link in the top bar shows it.
@Injectable({ providedIn: 'root' })
export class ModerationCount {
    private readonly api = inject(AdminApi);
    readonly count = signal(0);

    async refresh(): Promise<void> {
        try {
            this.count.set(await this.api.queueCount());
        } catch {
            // Offline, signed out or not a moderator: keep the last count.
        }
    }
}

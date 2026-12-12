import { Injectable, inject, signal } from '@angular/core';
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

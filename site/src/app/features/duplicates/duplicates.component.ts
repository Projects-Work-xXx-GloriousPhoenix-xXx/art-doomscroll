import { NgTemplateOutlet } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Artist, Duplicates, Work } from '../../core/api.models';
import { ConflictCount, DuplicateCount } from '../../core/conflict-count';
import { LibraryApi } from '../../core/library-api';
import { MediaBadgeComponent } from '../../shared/media-badge/media-badge.component';
import { onTabVisible } from '../../shared/on-tab-visible';
import { ProxiedImagePipe } from '../../shared/proxied-image.pipe';
import { SourceIconsComponent, SourceLink } from '../../shared/source-icons/source-icons.component';

// What happened to a pair on this page, until the next load: its card shows it with Undo.
interface Answer {
    same: boolean;
    // Same: the merge, to undo it first.
    mergeId?: string;
    conflict?: boolean;
}

// Possible duplicates (docs/duplicates.md): pairs of my library the server found by titles and artist names, best
// first, each side as the Library (Artists) shows it. Same merges them in my library, Not same is remembered; both
// can be undone while the page is open. The link to this page is in the top bar only while there are some.
@Component({
    selector: 'app-duplicates',
    imports: [ProxiedImagePipe, RouterLink, SourceIconsComponent, MediaBadgeComponent, NgTemplateOutlet],
    templateUrl: './duplicates.component.html',
    styleUrl: './duplicates.component.scss',
})
export default class DuplicatesComponent {
    private readonly api = inject(LibraryApi);
    private readonly count = inject(DuplicateCount);
    private readonly conflicts = inject(ConflictCount);

    protected readonly data = signal<Duplicates | null>(null);
    protected readonly error = signal<string | null>(null);
    protected readonly answers = signal<ReadonlyMap<string, Answer>>(new Map());
    protected readonly busy = signal<string | null>(null);

    constructor() {
        void this.load();
        // Works saved or merged elsewhere (another tab, the extension): load again when the tab comes back.
        onTabVisible(() => {
            if (!this.busy()) void this.load();
        });
    }

    private async load(): Promise<void> {
        try {
            const data = await this.api.duplicates();
            this.answers.set(new Map());
            this.data.set(data);
            this.count.count.set(data.works.length + data.artists.length);
        } catch {
            this.error.set("Couldn't load the possible duplicates. Reload the page.");
        }
    }

    protected async same(id: string): Promise<void> {
        await this.answer(id, async () => {
            const merge = await this.api.sameDuplicate(id);
            void this.conflicts.refresh();
            return { same: true, mergeId: merge.mergeId, conflict: merge.conflict };
        });
    }

    protected async notSame(id: string): Promise<void> {
        await this.answer(id, async () => {
            await this.api.notSameDuplicate(id);
            return { same: false };
        });
    }

    protected async undo(id: string): Promise<void> {
        const answer = this.answers().get(id);
        if (!answer || this.busy()) return;
        this.busy.set(id);
        this.error.set(null);
        try {
            if (answer.mergeId) await this.api.undoMerge(answer.mergeId);
            await this.api.reopenDuplicate(id);
            this.setAnswer(id, null);
            void this.conflicts.refresh();
        } catch {
            this.error.set("Couldn't undo. Try again.");
        } finally {
            this.busy.set(null);
        }
    }

    private async answer(id: string, send: () => Promise<Answer>): Promise<void> {
        if (this.busy()) return;
        this.busy.set(id);
        this.error.set(null);
        try {
            this.setAnswer(id, await send());
        } catch {
            this.error.set("Couldn't save the answer. Try again.");
        } finally {
            this.busy.set(null);
        }
    }

    private setAnswer(id: string, answer: Answer | null): void {
        const next = new Map(this.answers());
        if (answer) next.set(id, answer);
        else next.delete(id);
        this.answers.set(next);
        const d = this.data();
        if (d) this.count.count.set(d.works.length + d.artists.length - next.size);
    }

    protected workLinks(work: Work): SourceLink[] {
        return work.sources.map((s) => ({ platform: s.platform, url: s.url, label: `${s.platform} · ${s.status}` }));
    }

    protected artistLinks(artist: Artist): SourceLink[] {
        return artist.profiles.map((p) => ({
            platform: p.platform,
            url: p.profileUrl,
            label: p.handle ? `${p.platform} @${p.handle}` : p.platform,
        }));
    }
}

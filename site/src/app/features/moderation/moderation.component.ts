import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { AdminApi, ModerationAction, ModerationPair, ModerationSide, ModerationView } from '../../core/admin-api';
import { Page } from '../../core/api.models';
import { ModerationCount } from '../../core/conflict-count';
import { MediaBadgeComponent } from '../../shared/media-badge/media-badge.component';
import { onTabVisible } from '../../shared/on-tab-visible';
import { ProxiedImagePipe } from '../../shared/proxied-image.pipe';
import { SourceIconsComponent, SourceLink } from '../../shared/source-icons/source-icons.component';

// Moderation (moderators and the admin, docs/duplicates.md): catalog pairs people merged or answered. Queue: reported
// and disputed pairs; Waiting: open pairs still collecting votes; Decided: merged and rejected, with Undo (a merge) and
// Reopen (a rejection). A merge here merges the pair for everyone: in the catalog and in every library holding both.
@Component({
    selector: 'app-moderation',
    imports: [DatePipe, NgTemplateOutlet, ProxiedImagePipe, MediaBadgeComponent, SourceIconsComponent],
    templateUrl: './moderation.component.html',
    styleUrl: './moderation.component.scss',
})
export default class ModerationComponent {
    private readonly api = inject(AdminApi);
    private readonly count = inject(ModerationCount);

    protected readonly views: { id: ModerationView; label: string }[] = [
        { id: 'queue', label: 'Queue' },
        { id: 'waiting', label: 'Waiting for votes' },
        { id: 'decided', label: 'Decided' },
    ];
    protected readonly view = signal<ModerationView>('queue');
    protected readonly page = signal(1);
    protected readonly data = signal<Page<ModerationPair> | null>(null);
    protected readonly error = signal<string | null>(null);
    protected readonly busy = signal<string | null>(null);
    // What was just done to a pair on this list: its card says so until the list is loaded again.
    protected readonly done = signal<ReadonlyMap<string, string>>(new Map());

    constructor() {
        void this.load();
        // Pairs change elsewhere (merges in another tab, other moderators): load again when the tab comes back.
        onTabVisible(() => {
            if (!this.busy()) void this.load(true);
        });
    }

    protected show(view: ModerationView): void {
        if (view === this.view()) return;
        this.view.set(view);
        this.page.set(1);
        void this.load();
    }

    protected go(page: number): void {
        this.page.set(page);
        void this.load();
    }

    // quiet: keep the list on screen while it loads (coming back to the tab), not "Loading…".
    private async load(quiet = false): Promise<void> {
        if (!quiet) this.data.set(null);
        try {
            const data = await this.api.pairs(this.view(), this.page());
            this.done.set(new Map());
            this.data.set(data);
            this.error.set(null);
        } catch {
            this.error.set("Couldn't load the pairs. Reload the page.");
        }
    }

    protected async decide(pair: ModerationPair, action: ModerationAction): Promise<void> {
        if (this.busy()) return;
        this.busy.set(pair.id);
        this.error.set(null);
        try {
            await this.api.decide(pair.id, action);
            const text = { merge: 'Merged for everyone.', reject: 'Rejected: not the same.', undo: 'Merge undone: rejected.', reopen: 'Reopened: back to the votes.', keep: 'Kept merged.' }[action];
            this.done.set(new Map(this.done()).set(pair.id, text));
            void this.count.refresh();
        } catch {
            this.error.set("Couldn't save the decision. Reload the page and try again.");
        } finally {
            this.busy.set(null);
        }
    }

    protected links(side: ModerationSide): SourceLink[] {
        return side.links.map((l) => ({ platform: l.platform, url: l.url, label: l.platform }));
    }
}

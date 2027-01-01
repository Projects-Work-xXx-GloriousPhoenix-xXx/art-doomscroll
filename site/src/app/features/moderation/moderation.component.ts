import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { IconComponent } from '../../shared/icon/icon.component';
import { AdminApi, ModerationAction, ModerationGroup, ModerationItem, ModerationView } from '../../core/admin-api';
import { Page } from '../../core/api.models';
import { ModerationCount } from '../../core/conflict-count';
import { MediaBadgeComponent } from '../../shared/media-badge/media-badge.component';
import { onTabVisible } from '../../shared/on-tab-visible';
import { ProxiedImagePipe } from '../../shared/proxied-image.pipe';
import { largestSet, stillOpen, toggled } from '../../shared/similar-groups';
import { SourceIconsComponent, SourceLink } from '../../shared/source-icons/source-icons.component';

// A group and what was done to it on this page. It can take several decisions: A = B first, then whether C = D.
interface Card {
    group: ModerationGroup;
    // Still asked about, and those of them ticked as the same.
    open: ReadonlySet<string>;
    ticked: ReadonlySet<string>;
    merged: ReadonlySet<string>;
    // The pairs decided here, for Undo.
    decided: string[];
    // Said once nothing is left to ask.
    note: string | null;
}

function toCard(group: ModerationGroup): Card {
    const open = new Set(group.items.map((i) => i.id));
    return { group, open, ticked: likely(open, group), merged: new Set(), decided: [], note: null };
}

// Pairs with more votes for "the same" than against.
function likely(open: ReadonlySet<string>, group: ModerationGroup): ReadonlySet<string> {
    return largestSet(open, group.pairs.filter((p) => p.yes > p.no));
}

// Moderation (moderators and the admin, docs/duplicates.md): works and artists people merged or answered, in groups.
// Queue: reported and disputed ones; Waiting: those still collecting votes; Decided: merged and rejected, a card per
// decision, with Undo merge and Reopen. Two are merged or not; of three or more the ticked ones are merged and the
// others kept apart from them. A merge here is for everyone: in the catalog and in every library that has them.
@Component({
    selector: 'app-moderation',
    imports: [IconComponent, DatePipe, NgTemplateOutlet, ProxiedImagePipe, MediaBadgeComponent, SourceIconsComponent],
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
    protected readonly data = signal<Page<Card> | null>(null);
    // Artists first: few and small, they would be lost below the works.
    protected readonly sections = computed(() => (['Artist', 'Work'] as const)
        .map((kind) => ({ kind, cards: this.data()?.items.filter((c) => c.group.kind === kind) ?? [] }))
        .filter((s) => s.cards.length > 0));
    protected readonly votesHint = 'Same / not the same, from people who have them in their library';
    protected readonly error = signal<string | null>(null);
    protected readonly busy = signal<string | null>(null);

    constructor() {
        void this.load();
        // Groups change elsewhere (merges in another tab, other moderators): load again when the tab comes back.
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
            const data = await this.api.moderationGroups(this.view(), this.page());
            this.data.set({ ...data, items: data.items.map(toCard) });
            this.error.set(null);
        } catch {
            this.error.set("Couldn't load the list. Reload the page.");
        }
    }

    protected toggle(card: Card, id: string): void {
        // The card as it is now: the template's can be one click old.
        const now = this.data()?.items.find((c) => c.group.id === card.group.id);
        if (now && this.busy() !== card.group.id) this.replace({ ...now, ticked: toggled(now.ticked, id) });
    }

    protected async decide(card: Card, same: string[]): Promise<void> {
        await this.save(card, async () => {
            const apart = [...card.open].filter((id) => !same.includes(id));
            const decided = await this.api.decide(card.group.kind, same, apart);
            const open = stillOpen(card.open, same, card.group.pairs);
            const merged = new Set([...card.merged, ...same]);
            this.replace({
                ...card, open, merged, ticked: likely(open, card.group), decided: [...card.decided, ...decided],
                note: open.size > 0 ? null : merged.size > 0 ? 'Merged for everyone.' : 'Rejected: not the same.',
            });
        });
    }

    // Every decision made on the card taken back: the votes count again.
    protected async undo(card: Card): Promise<void> {
        await this.save(card, async () => {
            await this.api.decidePairs('reopen', card.decided);
            this.replace(toCard(card.group));
        });
    }

    protected async act(card: Card, action: ModerationAction): Promise<void> {
        await this.save(card, async () => {
            await this.api.decidePairs(action, card.group.pairs.map((p) => p.id));
            const note = { undo: 'Merge undone: rejected.', reopen: 'Reopened: back to the votes.', keep: 'Kept merged.' }[action];
            this.replace({ ...card, note });
        });
    }

    private async save(card: Card, send: () => Promise<void>): Promise<void> {
        if (this.busy()) return;
        this.busy.set(card.group.id);
        this.error.set(null);
        try {
            await send();
            void this.count.refresh();
        } catch {
            this.error.set("Couldn't save the decision. Reload the page and try again.");
        } finally {
            this.busy.set(null);
        }
    }

    private replace(card: Card): void {
        this.data.update((d) => d && { ...d, items: d.items.map((c) => (c.group.id === card.group.id ? card : c)) });
    }

    // The most votes on one of the item's pairs: a person votes once per pair, so a sum would count them twice.
    protected votes(group: ModerationGroup, id: string): { yes: number; no: number } {
        const pairs = group.pairs.filter((p) => p.aId === id || p.bId === id);
        return { yes: Math.max(...pairs.map((p) => p.yes)), no: Math.max(...pairs.map((p) => p.no)) };
    }

    protected links(item: ModerationItem): SourceLink[] {
        return item.links.map((l) => ({ platform: l.platform, url: l.url, label: l.platform }));
    }
}

import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/icon/icon.component';
import { Artist, Work, WorkInCommon } from '../../core/api.models';
import { ConflictCount, DuplicateCount } from '../../core/conflict-count';
import { LibraryApi } from '../../core/library-api';
import { MediaBadgeComponent } from '../../shared/media-badge/media-badge.component';
import { onTabVisible } from '../../shared/on-tab-visible';
import { ProxiedImagePipe } from '../../shared/proxied-image.pipe';
import { RefreshButtonComponent } from '../../shared/refresh-button/refresh-button.component';
import { SourceIconsComponent, SourceLink } from '../../shared/source-icons/source-icons.component';
import { workLinks } from '../../shared/source-icons/work-links';
import { Card, Item, answered, commonPairs, reasonOf, shownItems, toCard, toggle } from './duplicate-card';

// The works two artists of a card have in common, with the artists' names.
interface CommonOf {
    a: string;
    b: string;
    works: WorkInCommon[];
}

// Possible duplicates (docs/duplicates.md): groups of my library the server found by pictures, titles and artist
// names, best first, each item as the Library (Artists) shows it. Two: Same or Not same. More: tick the ones that are
// the same and merge them; the others are remembered as not the same as those, and asked about if they look alike
// themselves. An answer can be undone until the list is loaded again (Refresh, coming back to the tab). The link to
// this page is in the top bar only while there are some.
@Component({
    selector: 'app-duplicates',
    imports: [IconComponent, ProxiedImagePipe, RouterLink, SourceIconsComponent, MediaBadgeComponent, NgTemplateOutlet, RefreshButtonComponent],
    templateUrl: './duplicates.component.html',
    styleUrl: './duplicates.component.scss',
})
export default class DuplicatesComponent {
    private readonly api = inject(LibraryApi);
    private readonly count = inject(DuplicateCount);
    private readonly conflicts = inject(ConflictCount);

    protected readonly cards = signal<Card[] | null>(null);
    // Artists first: few and small, they would be lost below the works.
    protected readonly sections = computed(() => [
        { title: 'Artists', cards: this.cards()?.filter((c) => c.kind === 'Artist') ?? [] },
        { title: 'Works', cards: this.cards()?.filter((c) => c.kind === 'Work') ?? [] },
    ].filter((s) => s.cards.length > 0));
    protected readonly error = signal<string | null>(null);
    // The card whose answer is being saved.
    protected readonly busy = signal<string | null>(null);
    protected readonly loading = signal(false);

    // Opened "works in common" of the artist cards: by card, for each pair of artists; null while loading.
    protected readonly common = signal<ReadonlyMap<string, CommonOf[] | null>>(new Map());

    protected readonly commonPairs = commonPairs;
    protected readonly shownItems = shownItems;
    protected readonly reasonOf = reasonOf;

    constructor() {
        void this.load();
        // Works saved or merged elsewhere (another tab, the extension): load again when the tab comes back.
        onTabVisible(() => {
            void this.load();
        });
    }

    // Without the answered groups, and with the new ones.
    protected async load(): Promise<void> {
        if (this.busy() || this.loading()) return;
        this.loading.set(true);
        this.error.set(null);
        try {
            const data = await this.api.duplicates();
            this.common.set(new Map());
            this.setCards([
                ...data.works.map((g) => toCard('Work', g)),
                ...data.artists.map((g) => toCard('Artist', g)),
            ]);
        } catch {
            this.error.set("Couldn't load the possible duplicates. Try the refresh button.");
        } finally {
            this.loading.set(false);
        }
    }

    protected async toggleCommon(card: Card): Promise<void> {
        if (this.common().has(card.key)) {
            this.setCommon(card, undefined);
            return;
        }
        this.setCommon(card, null);
        this.error.set(null);
        const name = (id: string) => (card.items.find((i) => i.id === id) as Artist).displayName;
        try {
            const found = await Promise.all(commonPairs(card).map(async (p) => (
                { a: name(p.aId), b: name(p.bId), works: await this.api.worksInCommon(p.aId, p.bId) })));
            // Closed, or the list loaded again, meanwhile.
            if (this.common().has(card.key)) this.setCommon(card, found);
        } catch {
            this.setCommon(card, undefined);
            this.error.set("Couldn't load the works in common. Try again.");
        }
    }

    private setCommon(card: Card, value: CommonOf[] | null | undefined): void {
        const next = new Map(this.common());
        if (value === undefined) next.delete(card.key);
        else next.set(card.key, value);
        this.common.set(next);
    }

    protected toggle(card: Card, id: string): void {
        // The card as it is now: the template's can be one click old.
        const now = this.cards()?.find((c) => c.key === card.key);
        if (now && this.busy() !== card.key) this.replace(toggle(now, id));
    }

    protected same(card: Card): Promise<void> {
        return this.answer(card, [...card.open]);
    }

    protected mergeTicked(card: Card): Promise<void> {
        return this.answer(card, [...card.ticked]);
    }

    protected notSame(card: Card): Promise<void> {
        return this.answer(card, []);
    }

    private async answer(card: Card, same: string[]): Promise<void> {
        await this.save(card, "Couldn't save the answer. Refresh the list and try again.", async () => {
            const apart = [...card.open].filter((id) => !same.includes(id));
            const answer = await this.api.answerDuplicates(card.kind, same, apart);
            this.replace(answered(card, same, answer));
            if (answer.merge) void this.conflicts.refresh();
        });
    }

    // Every answer on the card, the last first.
    protected async undo(card: Card): Promise<void> {
        await this.save(card, "Couldn't undo everything. Refresh the list to see what is left.", async () => {
            for (const answer of [...card.answers].reverse()) {
                if (answer.merge) await this.api.undoMerge(answer.merge.mergeId);
                await this.api.reopenDuplicates(answer.answered);
            }
            this.replace(toCard(card.kind, card));
            void this.conflicts.refresh();
        });
    }

    private async save(card: Card, failed: string, send: () => Promise<void>): Promise<void> {
        if (this.busy() || this.loading()) return;
        this.busy.set(card.key);
        this.error.set(null);
        try {
            await send();
        } catch {
            this.error.set(failed);
        } finally {
            this.busy.set(null);
        }
    }

    private replace(card: Card): void {
        this.setCards((this.cards() ?? []).map((c) => (c.key === card.key ? card : c)));
    }

    private setCards(cards: Card[]): void {
        this.cards.set(cards);
        this.count.count.set(cards.filter((c) => c.open.size > 0).length);
    }

    protected conflict(card: Card): boolean {
        return card.answers.some((a) => a.merge?.conflict);
    }

    protected asWork(item: Item): Work {
        return item as Work;
    }

    protected asArtist(item: Item): Artist {
        return item as Artist;
    }

    protected readonly workLinks = workLinks;

    protected artistLinks(artist: Artist): SourceLink[] {
        return artist.profiles.map((p) => ({
            platform: p.platform,
            url: p.profileUrl,
            label: p.handle ? `${p.platform} @${p.handle}` : p.platform,
        }));
    }
}

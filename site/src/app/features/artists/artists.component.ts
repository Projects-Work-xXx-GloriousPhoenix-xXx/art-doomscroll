import { HttpClient, httpResource } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { Params, Router, RouterLink } from '@angular/router';
import { IconComponent, IconName } from '../../shared/icon/icon.component';
import { environment } from '../../../environments/environment';
import { ARTIST_STATUSES, Artist, ArtistStatus, MergeResult, Page, Stats } from '../../core/api.models';
import { ConflictCount, DuplicateCount } from '../../core/conflict-count';
import { SourceIconsComponent, SourceLink } from '../../shared/source-icons/source-icons.component';
import { LibraryApi } from '../../core/library-api';
import { PendingRemovals, UNDO_MS } from '../../shared/pending-removals';
import { Selection } from '../../shared/selection';
import { BulkBarComponent } from '../../shared/bulk-bar/bulk-bar.component';
import { FitMiddleDirective } from '../../shared/fit-middle.directive';
import { PaginatorComponent } from '../../shared/paginator/paginator.component';
import { InfiniteList } from '../../shared/infinite-list';
import { LoadMoreComponent } from '../../shared/load-more/load-more.component';
import { SiteSettings } from '../../core/site-settings';
import { ProxiedImagePipe } from '../../shared/proxied-image.pipe';
import { RefreshButtonComponent } from '../../shared/refresh-button/refresh-button.component';
import { SearchBoxComponent } from '../../shared/search-box/search-box.component';
import { isLetter, isPlainPress, isUndoPress } from '../../shared/keyboard';
import { searchVariants } from '../../shared/search-variants';
import { CompactCountPipe } from '../../shared/compact-count.pipe';

const PAGE_SIZE = 20;
// The API's limit (UpdateArtistNote).
const NOTE_MAX = 1024;

interface Tab {
    status: ArtistStatus | null;
    label: string;
    // Hotkey: the label's first letter (unique on the page). Matched by physical key, so any layout works.
    key: string;
}

import { MediaBadgeComponent } from '../../shared/media-badge/media-badge.component';
@Component({
    selector: 'app-artists',
    imports: [IconComponent, NgTemplateOutlet, ProxiedImagePipe, FitMiddleDirective, SearchBoxComponent, PaginatorComponent, LoadMoreComponent, RefreshButtonComponent, RouterLink, MediaBadgeComponent, SourceIconsComponent, BulkBarComponent, CompactCountPipe],
    host: {
        '(document:keydown)': 'onKeydown($event)',
        '(document:click)': 'onDocumentClick($event)',
        '(window:beforeunload)': 'warnIfRemovalPending($event)',
    },
    templateUrl: './artists.component.html',
    styleUrl: './artists.component.scss',
})
export default class ArtistsComponent {
    private readonly router = inject(Router);
    private readonly api = inject(LibraryApi);
    private readonly conflicts = inject(ConflictCount);
    protected readonly duplicates = inject(DuplicateCount);

    // The row menu (⋯): statuses in the extension's labels, the note, removal.
    protected readonly actions: { status: ArtistStatus; icon: IconName; label: string }[] = [
        { status: 'Watching', icon: 'star', label: 'Follow' },
        { status: 'Queued', icon: 'clock', label: 'Later' },
        { status: 'Seen', icon: 'check', label: 'Seen' },
    ];
    protected readonly noteMax = NOTE_MAX;
    protected readonly undoSeconds = UNDO_MS / 1000;
    protected readonly removals = new PendingRemovals(inject(DestroyRef));
    // Select: bulk actions on many rows (the bar at the bottom).
    protected readonly selection = new Selection<Artist>();
    protected readonly bulkActions = this.actions.map((a) => ({ status: a.status, icon: a.icon, label: a.label }));
    // The artist whose menu is open, and the one whose note is being edited (one at a time).
    protected readonly menuFor = signal<string | null>(null);
    protected readonly editingNote = signal<string | null>(null);
    protected readonly noteDraft = signal('');
    protected readonly savingNote = signal(false);
    protected readonly actionError = signal<string | null>(null);
    // "Merge with…": the artist the picker is open for, its query and matches; then the merge made, with its Undo.
    protected readonly mergingFrom = signal<Artist | null>(null);
    protected readonly mergeQuery = signal('');
    protected readonly mergeMatches = signal<Artist[]>([]);
    protected readonly lastMerge = signal<MergeResult | null>(null);
    private mergeSearch: ReturnType<typeof setTimeout> | undefined;

    // Bound from the URL (?status=&q=&page=) by withComponentInputBinding, as on the Library page.
    readonly status = input(null, { transform: toStatus });
    readonly q = input('', { transform: (v: string | undefined) => v ?? '' });
    readonly page = input(1, { transform: (v: string | undefined) => Math.max(Number(v) || 1, 1) });

    protected readonly tabs: Tab[] = [null, ...ARTIST_STATUSES].map((status) => {
        const label = status ?? 'All';
        return { status, label, key: label.charAt(0) };
    });

    // The query and its kana spellings go as repeated ?search=; the API matches names and handles.
    private readonly listParams = computed(() => {
        const search = searchVariants(this.q());
        return {
            ...(this.status() ? { status: this.status()! } : {}),
            ...(search.length > 0 ? { search } : {}),
        };
    });
    // Infinite scroll always starts from the first page.
    protected readonly artists = httpResource<Page<Artist>>(() => ({
        url: `${environment.apiUrl}/artists`,
        params: { page: this.infinite() ? 1 : this.page(), pageSize: PAGE_SIZE, ...this.listParams() },
    }));

    // The previous page stays on screen while the next one loads.
    protected readonly shown = linkedSignal<Page<Artist> | undefined, Page<Artist> | undefined>({
        source: () => (this.artists.hasValue() ? this.artists.value() : undefined),
        computation: (current, previous) => current ?? previous?.value,
    });

    // Infinite scroll (Settings → Lists): the next pages are appended to `shown`.
    protected readonly infinite = inject(SiteSettings).infinite;
    protected readonly list = new InfiniteList<Artist>({
        http: inject(HttpClient),
        url: `${environment.apiUrl}/artists`,
        pageSize: PAGE_SIZE,
        params: () => this.listParams(),
        first: () => (this.artists.hasValue() ? this.artists.value() : undefined),
        loading: () => this.artists.isLoading(),
        shown: this.shown,
        matches: (artist) => !this.status() || artist.status === this.status() || artist.sources.some((s) => s.status === this.status()),
    });

    // Similar results (pg_trgm on the API: typos, other spellings), asked for only when a search found nothing
    // exactly. Same filters as the list; undefined request = no request.
    protected readonly similar = httpResource<Artist[]>(() => {
        const search = searchVariants(this.q());
        if (search.length === 0 || !this.artists.hasValue() || this.artists.value().totalCount > 0) return undefined;
        return {
            url: `${environment.apiUrl}/artists/similar`,
            params: {
                search,
                ...(this.status() ? { status: this.status()! } : {}),
            },
        };
    });

    // The rows on screen in their order (the list, or the similar results), for Shift+click and Select page.
    protected readonly onScreen = computed<Artist[]>(() => {
        const items = this.shown()?.items ?? [];
        return items.length > 0 ? items : (this.similar.value() ?? []);
    });

    protected readonly stats = httpResource<Stats>(() => `${environment.apiUrl}/me/stats`);

    protected count(status: ArtistStatus | null): number | null {
        const stats = this.stats.value();
        if (!stats) return null;
        return status ? stats.artists[status] : Object.values(stats.artists).reduce((sum, n) => sum + n, 0);
    }

    // Tab hotkeys (Library: A L Q D, Artists: A W Q S) switch the tab like a click. Escape closes the menu.
    protected onKeydown(event: KeyboardEvent): void {
        if (event.key === 'Escape' && this.menuFor()) {
            this.menuFor.set(null);
            return;
        }
        if (event.key === 'Escape' && this.mergingFrom()) {
            this.mergingFrom.set(null);
            return;
        }
        if (event.key === 'Escape' && this.selection.active()) {
            this.selection.stop();
            return;
        }
        if (isUndoPress(event)) {
            if (this.removals.undoLast()) event.preventDefault();
            return;
        }
        if (!isPlainPress(event)) return;
        const tab = this.tabs.find((t) => isLetter(event, t.key));
        if (!tab) return;
        event.preventDefault();
        if (tab.status !== this.status()) this.setStatus(tab.status);
    }

    protected setStatus(status: ArtistStatus | null): void {
        this.navigate({ status, page: null });
    }

    // From the paginator (buttons or ← / →); back to the top so the new page starts from its first row.
    protected goTo(page: number): void {
        this.navigate({ page: page > 1 ? page : null });
        window.scrollTo({ top: 0 });
    }

    protected onSearch(q: string): void {
        this.navigate({ q: q || null, page: null });
    }

    // The refresh button: the same list (filters, page) and the tab counts again; also retries after an error.
    protected refresh(): void {
        this.reloadList();
        this.similar.reload();
        this.stats.reload();
    }

    private reloadList(): void {
        if (!this.infinite() || !this.list.reload()) this.artists.reload();
    }

    protected toggleMenu(artist: Artist): void {
        this.menuFor.update((id) => (id === artist.id ? null : artist.id));
    }

    // A click outside the open menu closes it.
    protected onDocumentClick(event: MouseEvent): void {
        if (this.menuFor() && !(event.target as Element | null)?.closest('.menu-wrap')) this.menuFor.set(null);
    }

    protected async changeStatus(artist: Artist, status: ArtistStatus): Promise<void> {
        this.menuFor.set(null);
        if ((artist.status === status && !artist.conflict) || this.removals.has(artist.id)) return;
        const before = artist.status;
        this.actionError.set(null);
        // The status is the whole merged artist's: a conflict is settled.
        const sources = artist.sources;
        this.patchArtist(artist.id, { status, conflict: false, sources: sources.map((s) => ({ ...s, status })) });
        try {
            await this.api.setArtistStatus(artist.id, status);
            this.stats.reload();
            if (artist.conflict) void this.conflicts.refresh();
        } catch {
            this.patchArtist(artist.id, { status: before, conflict: artist.conflict, sources });
            this.actionError.set(`Couldn't change ${artist.displayName}. Try again.`);
        }
    }

    protected editNote(artist: Artist): void {
        this.menuFor.set(null);
        this.noteDraft.set(artist.note ?? '');
        this.editingNote.set(artist.id);
        // The editor is rendered on the next change detection; focus it then.
        setTimeout(() => document.querySelector<HTMLTextAreaElement>('.note-editor textarea')?.focus());
    }

    protected cancelNote(): void {
        this.editingNote.set(null);
    }

    // Ctrl/Cmd+Enter saves, Escape cancels.
    protected onNoteKeydown(event: KeyboardEvent, artist: Artist): void {
        if (event.key === 'Escape') {
            event.stopPropagation();
            this.cancelNote();
        } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void this.saveNote(artist);
        }
    }

    // An empty note removes it.
    protected async saveNote(artist: Artist): Promise<void> {
        this.savingNote.set(true);
        this.actionError.set(null);
        try {
            const note = await this.api.setArtistNote(artist.id, this.noteDraft());
            this.patchArtist(artist.id, { note });
            this.editingNote.set(null);
        } catch {
            this.actionError.set(`Couldn't save the note for ${artist.displayName}. Try again.`);
        } finally {
            this.savingNote.set(false);
        }
    }

    // Only the artist leaves my artists; the works stay in the library (DELETE /artists/{id}).
    protected remove(artist: Artist): void {
        this.menuFor.set(null);
        if (this.editingNote() === artist.id) this.editingNote.set(null);
        this.actionError.set(null);
        this.removals.schedule(artist.id, async () => {
            try {
                await this.api.deleteArtist(artist.id, true);
                void this.duplicates.refresh();
                this.dropArtist(artist.id);
                this.stats.reload();
            } catch {
                this.actionError.set(`Couldn't remove ${artist.displayName}. Try again.`);
            }
        });
    }

    // A merged artist's profiles for the icons, the main one's first.
    protected profileLinks(artist: Artist): SourceLink[] {
        return artist.profiles.map((p) => ({
            platform: p.platform,
            url: p.profileUrl,
            label: p.handle ? `${p.platform} @${p.handle}` : p.platform,
        }));
    }

    // Merge with…: my other artists by name, picked from a short list (docs/duplicates.md, step 1).
    protected startMerge(artist: Artist): void {
        this.menuFor.set(null);
        this.mergingFrom.set(artist);
        this.mergeQuery.set('');
        this.mergeMatches.set([]);
        setTimeout(() => document.querySelector<HTMLInputElement>('.merge-picker input')?.focus());
    }

    protected onMergeQuery(query: string): void {
        this.mergeQuery.set(query);
        clearTimeout(this.mergeSearch);
        const from = this.mergingFrom();
        if (!from || query.trim().length < 2) {
            this.mergeMatches.set([]);
            return;
        }
        this.mergeSearch = setTimeout(async () => {
            try {
                const found = await this.api.searchArtists(query.trim());
                const own = new Set(from.sources.map((s) => s.id));
                this.mergeMatches.set(found.filter((a) => !own.has(a.id)));
            } catch {
                this.mergeMatches.set([]);
            }
        }, 250);
    }

    protected async merge(other: Artist): Promise<void> {
        const from = this.mergingFrom();
        if (!from) return;
        this.mergingFrom.set(null);
        this.actionError.set(null);
        try {
            this.lastMerge.set(await this.api.mergeArtists([from.id, other.id]));
            this.refresh();
            void this.conflicts.refresh();
            void this.duplicates.refresh();
        } catch {
            this.actionError.set(`Couldn't merge ${from.displayName} and ${other.displayName}. Try again.`);
        }
    }

    // Split off one artist of a merged one (from the merged list under the row).
    protected async split(artistId: string): Promise<void> {
        this.mergingFrom.set(null);
        this.actionError.set(null);
        try {
            this.lastMerge.set(await this.api.splitArtist(artistId));
            this.refresh();
            void this.conflicts.refresh();
            void this.duplicates.refresh();
        } catch {
            this.actionError.set("Couldn't split the artist off. Try again.");
        }
    }

    protected async undoMerge(): Promise<void> {
        const merge = this.lastMerge();
        if (!merge) return;
        this.lastMerge.set(null);
        try {
            await this.api.undoMerge(merge.mergeId);
        } catch {
            this.actionError.set("Couldn't undo the merge. Try again.");
        }
        this.refresh();
        void this.conflicts.refresh();
        void this.duplicates.refresh();
    }

    protected startSelecting(): void {
        this.menuFor.set(null);
        this.mergingFrom.set(null);
        this.editingNote.set(null);
        this.selection.start();
    }

    // While selecting, a click anywhere on a row picks it (links on it do not open).
    protected onRowClick(event: MouseEvent, artist: Artist): void {
        if (!this.selection.active()) return;
        event.preventDefault();
        if (!this.removals.has(artist.id)) this.selection.toggle(artist, event.shiftKey, this.onScreen());
    }

    // The bar's status buttons: every selected artist gets it (a merged one: all its artists).
    protected async bulkStatus(status: string): Promise<void> {
        const artists = [...this.selection.items().values()];
        if (artists.length === 0) return;
        const next = status as ArtistStatus;
        this.actionError.set(null);
        for (const a of artists) {
            this.patchArtist(a.id, { status: next, conflict: false, sources: a.sources.map((s) => ({ ...s, status: next })) });
        }
        this.selection.clear();
        try {
            await this.api.setArtistStatuses(artists.map((a) => a.id), next);
            if (artists.some((a) => a.conflict)) void this.conflicts.refresh();
        } catch {
            this.actionError.set(`Couldn't change ${artists.length === 1 ? 'the artist' : artists.length + ' artists'}. Try again.`);
            this.reloadList();
        }
        this.stats.reload();
    }

    // Remove from artists: one request for all of them, after the usual Undo time; the works stay.
    protected bulkRemove(): void {
        const ids = this.selection.ids();
        if (ids.length === 0) return;
        this.actionError.set(null);
        this.selection.clear();
        this.removals.scheduleMany(ids, async (fresh) => {
            try {
                await this.api.deleteArtists(fresh);
                void this.duplicates.refresh();
                for (const id of fresh) this.dropArtist(id);
                this.stats.reload();
            } catch {
                this.actionError.set(`Couldn't remove ${fresh.length === 1 ? 'the artist' : fresh.length + ' artists'}. Try again.`);
            }
        });
    }

    protected undoRemove(artist: Artist): void {
        this.removals.undo(artist.id);
    }

    protected warnIfRemovalPending(e: BeforeUnloadEvent): void {
        if (this.removals.hasPending()) e.preventDefault();
    }

    private patchArtist(id: string, patch: Partial<Artist>): void {
        const apply = (items: Artist[]) => items.map((a) => (a.id === id ? { ...a, ...patch } : a));
        this.shown.update((page) => (page ? { ...page, items: apply(page.items) } : page));
        if (this.similar.hasValue()) this.similar.set(apply(this.similar.value()));
    }

    private dropArtist(id: string): void {
        this.shown.update((page) =>
            page ? { ...page, items: page.items.filter((a) => a.id !== id), totalCount: page.totalCount - 1 } : page,
        );
        if (this.similar.hasValue()) this.similar.set(this.similar.value().filter((a) => a.id !== id));
    }

    private navigate(params: Params): void {
        this.router.navigate([], { queryParams: params, queryParamsHandling: 'merge' });
    }
}

function toStatus(value: string | undefined): ArtistStatus | null {
    return ARTIST_STATUSES.includes(value as ArtistStatus) ? (value as ArtistStatus) : null;
}

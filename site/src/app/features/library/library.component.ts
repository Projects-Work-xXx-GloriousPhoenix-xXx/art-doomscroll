import { httpResource } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { Params, Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { Page, Stats, Work, WORK_STATUSES, WorkStatus } from '../../core/api.models';
import { LibraryApi } from '../../core/library-api';
import { PendingRemovals, UNDO_MS } from '../../shared/pending-removals';
import { PaginatorComponent } from '../../shared/paginator/paginator.component';
import { ProxiedImagePipe } from '../../shared/proxied-image.pipe';
import { RefreshButtonComponent } from '../../shared/refresh-button/refresh-button.component';
import { SearchBoxComponent } from '../../shared/search-box/search-box.component';
import { isLetter, isPlainPress, isUndoPress } from '../../shared/keyboard';
import { searchVariants } from '../../shared/search-variants';

const PAGE_SIZE = 40;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Tab {
    status: WorkStatus | null;
    label: string;
    // Hotkey: the label's first letter (unique on the page). Matched by physical key, so any layout works.
    key: string;
}

@Component({
    selector: 'app-library',
    imports: [NgTemplateOutlet, ProxiedImagePipe, SearchBoxComponent, PaginatorComponent, RefreshButtonComponent],
    host: {
        '(document:keydown)': 'onKeydown($event)',
        '(window:beforeunload)': 'warnIfRemovalPending($event)',
    },
    templateUrl: './library.component.html',
    styleUrl: './library.component.scss',
})
export default class LibraryComponent {
    private readonly router = inject(Router);
    private readonly api = inject(LibraryApi);

    // Status buttons on a tile, in the extension's order and labels.
    protected readonly actions: { status: WorkStatus; icon: string; label: string }[] = [
        { status: 'Liked', icon: '♥', label: 'Like' },
        { status: 'Queued', icon: '⏱', label: 'Later' },
        { status: 'Disliked', icon: '✕', label: 'Dislike' },
    ];
    protected readonly undoSeconds = UNDO_MS / 1000;
    protected readonly removals = new PendingRemovals(inject(DestroyRef));
    // A failed change, shown above the grid until the next action.
    protected readonly actionError = signal<string | null>(null);

    // Bound from the URL (?status=&q=&page=&artist=) by withComponentInputBinding.
    readonly status = input(null, { transform: toStatus });
    readonly q = input('', { transform: (v: string | undefined) => v ?? '' });
    readonly page = input(1, { transform: (v: string | undefined) => Math.max(Number(v) || 1, 1) });
    // Artist id from the Artists page ("N works ›"); anything that is not a GUID is ignored.
    readonly artist = input(null, { transform: (v: string | undefined) => (v && GUID.test(v) ? v : null) });

    protected readonly tabs: Tab[] = [null, ...WORK_STATUSES].map((status) => {
        const label = status ?? 'All';
        return { status, label, key: label.charAt(0) };
    });

    // The query and its kana spellings go as repeated ?search= ("mi" → mi, み, ミ); the API matches any of them.
    protected readonly works = httpResource<Page<Work>>(() => {
        const search = searchVariants(this.q());
        return {
            url: `${environment.apiUrl}/works`,
            params: {
                page: this.page(),
                pageSize: PAGE_SIZE,
                ...(this.status() ? { status: this.status()! } : {}),
                ...(search.length > 0 ? { search } : {}),
                ...(this.artist() ? { artistId: this.artist()! } : {}),
            },
        };
    });

    // The previous page stays on screen while the next one loads.
    protected readonly shown = linkedSignal<Page<Work> | undefined, Page<Work> | undefined>({
        source: () => (this.works.hasValue() ? this.works.value() : undefined),
        computation: (current, previous) => current ?? previous?.value,
    });

    // Name for the artist filter chip: every work in the filtered list has the same artist.
    protected readonly artistName = computed(() =>
        this.artist() ? (this.shown()?.items[0]?.artist.displayName ?? null) : null,
    );

    // Similar results (pg_trgm on the API: typos, other spellings), asked for only when a search found nothing
    // exactly. Same filters as the list; undefined request = no request.
    protected readonly similar = httpResource<Work[]>(() => {
        const search = searchVariants(this.q());
        if (search.length === 0 || !this.works.hasValue() || this.works.value().totalCount > 0) return undefined;
        return {
            url: `${environment.apiUrl}/works/similar`,
            params: {
                search,
                ...(this.status() ? { status: this.status()! } : {}),
                ...(this.artist() ? { artistId: this.artist()! } : {}),
            },
        };
    });

    protected readonly stats = httpResource<Stats>(() => `${environment.apiUrl}/me/stats`);

    protected count(status: WorkStatus | null): number | null {
        const stats = this.stats.value();
        if (!stats) return null;
        return status ? stats.works[status] : Object.values(stats.works).reduce((sum, n) => sum + n, 0);
    }

    // Tab hotkeys (Library: A L Q D, Artists: A W Q S) switch the tab like a click.
    protected onKeydown(event: KeyboardEvent): void {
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

    protected setStatus(status: WorkStatus | null): void {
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

    // The refresh button: the same list (filters, page) and the tab counts again, e.g. after changes made in the
    // extension while this tab was open. Also retries after an error.
    protected refresh(): void {
        this.works.reload();
        this.similar.reload();
        this.stats.reload();
    }

    // The tile keeps its place with the new badge even when it no longer fits the tab (Liked on the Queued tab):
    // the grid does not jump under the cursor. It leaves on the next load (refresh, page, tab). Counts reload.
    protected async changeStatus(work: Work, status: WorkStatus): Promise<void> {
        if (work.status === status || this.removals.has(work.id)) return;
        const before = work.status;
        this.actionError.set(null);
        this.patchWork(work.id, { status });
        try {
            await this.api.setWorkStatus(work.id, status);
            this.stats.reload();
        } catch {
            this.patchWork(work.id, { status: before });
            this.actionError.set(`Couldn't change “${work.title ?? 'Untitled'}”. Try again.`);
        }
    }

    protected remove(work: Work): void {
        this.actionError.set(null);
        this.removals.schedule(work.id, async () => {
            try {
                await this.api.deleteWork(work.id);
                this.dropWork(work.id);
                this.stats.reload();
            } catch {
                this.actionError.set(`Couldn't remove “${work.title ?? 'Untitled'}”. Try again.`);
            }
        });
    }

    protected undoRemove(work: Work): void {
        this.removals.undo(work.id);
    }

    protected warnIfRemovalPending(e: BeforeUnloadEvent): void {
        if (this.removals.hasPending()) e.preventDefault();
    }

    // The list and the similar results both show tiles; a change applies wherever the work is shown.
    private patchWork(id: string, patch: Partial<Work>): void {
        const apply = (items: Work[]) => items.map((w) => (w.id === id ? { ...w, ...patch } : w));
        this.shown.update((page) => (page ? { ...page, items: apply(page.items) } : page));
        if (this.similar.hasValue()) this.similar.set(apply(this.similar.value()));
    }

    private dropWork(id: string): void {
        this.shown.update((page) =>
            page ? { ...page, items: page.items.filter((w) => w.id !== id), totalCount: page.totalCount - 1 } : page,
        );
        if (this.similar.hasValue()) this.similar.set(this.similar.value().filter((w) => w.id !== id));
    }

    protected clearArtist(): void {
        this.navigate({ artist: null, page: null });
    }

    private navigate(params: Params): void {
        this.router.navigate([], { queryParams: params, queryParamsHandling: 'merge' });
    }
}

function toStatus(value: string | undefined): WorkStatus | null {
    return WORK_STATUSES.includes(value as WorkStatus) ? (value as WorkStatus) : null;
}

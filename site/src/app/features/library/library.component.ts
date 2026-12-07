import { httpResource } from '@angular/common/http';
import { Component, inject, input } from '@angular/core';
import { Params, Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { Page, Stats, Work, WORK_STATUSES, WorkStatus } from '../../core/api.models';
import { ProxiedImagePipe } from '../../shared/proxied-image.pipe';
import { searchVariants } from '../../shared/search-variants';
import { debounceTime, filter, Subject } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { linkedSignal } from '@angular/core';

const PAGE_SIZE = 40;
const SEARCH_DELAY = 300;

interface Tab {
    status: WorkStatus | null;
    label: string;
}

@Component({
    selector: 'app-library',
    imports: [ProxiedImagePipe],
    templateUrl: './library.component.html',
    styleUrl: './library.component.scss',
})
export default class LibraryComponent {
    private readonly router = inject(Router);

    readonly status = input(null, { transform: toStatus });
    readonly q = input('', { transform: (v: string | undefined) => v ?? '' });
    readonly page = input(1, { transform: (v: string | undefined) => Math.max(Number(v) || 1, 1) });
    private readonly searchInput = new Subject<string>();

    // What the search field shows: follows the URL (?q=), and the user's typing before the debounce sends it.
    protected readonly searchText = linkedSignal(() => this.q());

    constructor() {
        // Compared with the URL, not with the previous value: clearing navigates directly, bypassing this stream,
        // and distinctUntilChanged would then block typing the same text again.
        this.searchInput
            .pipe(
                debounceTime(SEARCH_DELAY),
                filter((q) => q !== this.q()),
                takeUntilDestroyed(),
            )
            .subscribe((q) => this.navigate({ q: q || null, page: null }));
    }

    protected readonly tabs: Tab[] = [{ status: null, label: 'All' }, ...WORK_STATUSES.map((s) => ({ status: s, label: s }))];

    protected readonly shown = linkedSignal<Page<Work> | undefined, Page<Work> | undefined>({
        source: () => (this.works.hasValue() ? this.works.value() : undefined),
        computation: (current, previous) => current ?? previous?.value,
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
            },
        };
    });

    protected readonly stats = httpResource<Stats>(() => `${environment.apiUrl}/me/stats`);

    protected count(status: WorkStatus | null): number | null {
        const stats = this.stats.value();
        if (!stats) return null;
        return status ? stats.works[status] : Object.values(stats.works).reduce((sum, n) => sum + n, 0);
    }

    protected setStatus(status: WorkStatus | null): void {
        this.navigate({ status, page: null });
    }

    protected goTo(page: number): void {
        this.navigate({ page: page > 1 ? page : null });
    }

    protected onSearch(value: string): void {
        this.searchText.set(value);
        this.searchInput.next(value);
    }

    // Clears at once, without the debounce, and keeps the focus in the field.
    protected clearSearch(box: HTMLInputElement): void {
        this.searchText.set('');
        this.searchInput.next(''); // replaces a value still waiting in the debounce, so it cannot come back
        box.focus();
        if (this.q()) this.navigate({ q: null, page: null });
    }

    private navigate(params: Params): void {
        this.router.navigate([], { queryParams: params, queryParamsHandling: 'merge' });
    }
}

function toStatus(value: string | undefined): WorkStatus | null {
    return WORK_STATUSES.includes(value as WorkStatus) ? (value as WorkStatus) : null;
}
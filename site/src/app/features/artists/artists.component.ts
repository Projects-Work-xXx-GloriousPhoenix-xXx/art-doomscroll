import { httpResource } from '@angular/common/http';
import { Component, inject, input, linkedSignal } from '@angular/core';
import { Params, Router, RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { ARTIST_STATUSES, Artist, ArtistStatus, Page, Stats } from '../../core/api.models';
import { FitMiddleDirective } from '../../shared/fit-middle.directive';
import { PaginatorComponent } from '../../shared/paginator/paginator.component';
import { ProxiedImagePipe } from '../../shared/proxied-image.pipe';
import { RefreshButtonComponent } from '../../shared/refresh-button/refresh-button.component';
import { SearchBoxComponent } from '../../shared/search-box/search-box.component';
import { searchVariants } from '../../shared/search-variants';

const PAGE_SIZE = 20;

interface Tab {
    status: ArtistStatus | null;
    label: string;
}

@Component({
    selector: 'app-artists',
    imports: [ProxiedImagePipe, FitMiddleDirective, SearchBoxComponent, PaginatorComponent, RefreshButtonComponent, RouterLink],
    templateUrl: './artists.component.html',
    styleUrl: './artists.component.scss',
})
export default class ArtistsComponent {
    private readonly router = inject(Router);

    // Bound from the URL (?status=&q=&page=) by withComponentInputBinding, as on the Library page.
    readonly status = input(null, { transform: toStatus });
    readonly q = input('', { transform: (v: string | undefined) => v ?? '' });
    readonly page = input(1, { transform: (v: string | undefined) => Math.max(Number(v) || 1, 1) });

    protected readonly tabs: Tab[] = [{ status: null, label: 'All' }, ...ARTIST_STATUSES.map((s) => ({ status: s, label: s }))];

    // The query and its kana spellings go as repeated ?search=; the API matches names and handles.
    protected readonly artists = httpResource<Page<Artist>>(() => {
        const search = searchVariants(this.q());
        return {
            url: `${environment.apiUrl}/artists`,
            params: {
                page: this.page(),
                pageSize: PAGE_SIZE,
                ...(this.status() ? { status: this.status()! } : {}),
                ...(search.length > 0 ? { search } : {}),
            },
        };
    });

    // The previous page stays on screen while the next one loads.
    protected readonly shown = linkedSignal<Page<Artist> | undefined, Page<Artist> | undefined>({
        source: () => (this.artists.hasValue() ? this.artists.value() : undefined),
        computation: (current, previous) => current ?? previous?.value,
    });

    protected readonly stats = httpResource<Stats>(() => `${environment.apiUrl}/me/stats`);

    protected count(status: ArtistStatus | null): number | null {
        const stats = this.stats.value();
        if (!stats) return null;
        return status ? stats.artists[status] : Object.values(stats.artists).reduce((sum, n) => sum + n, 0);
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
        this.artists.reload();
        this.stats.reload();
    }

    private navigate(params: Params): void {
        this.router.navigate([], { queryParams: params, queryParamsHandling: 'merge' });
    }
}

function toStatus(value: string | undefined): ArtistStatus | null {
    return ARTIST_STATUSES.includes(value as ArtistStatus) ? (value as ArtistStatus) : null;
}

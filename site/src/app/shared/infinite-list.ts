import { HttpClient } from '@angular/common/http';
import { WritableSignal, computed, linkedSignal, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Page } from '../core/api.models';

// The API's largest page, and how many of them reload() asks for at most.
const RELOAD_PAGE_SIZE = 100;
const RELOAD_MAX_PAGES = 10;

type QueryParams = Record<string, string | number | readonly string[]>;

interface Options<T> {
    http: HttpClient;
    url: string;
    pageSize: number;
    // The list's filters, without page and pageSize.
    params: () => QueryParams;
    // The first page as the resource loaded it (undefined: none yet) and whether it is loading again.
    first: () => Page<T> | undefined;
    loading: () => boolean;
    // What is on screen; more() appends to it.
    shown: WritableSignal<Page<T> | undefined>;
    // Whether the item still belongs to the list on the server (a work liked on the Queued tab does not).
    matches: (item: T) => boolean;
}

// Infinite scroll over a paged endpoint: the resource loads page 1, more() appends the next ones to `shown`.
export class InfiniteList<T extends { id: string }> {
    readonly loading = signal(false);
    readonly reloading = signal(false);
    readonly failed = signal(false);

    // The server has nothing we do not show; a new first page starts over.
    private readonly ended: WritableSignal<boolean>;
    readonly hasMore = computed(() => {
        const page = this.o.shown();
        return !!page && !this.ended() && this.matching(page) < page.totalCount;
    });

    constructor(private readonly o: Options<T>) {
        this.ended = linkedSignal({ source: () => this.o.first(), computation: () => false });
    }

    async more(): Promise<void> {
        const first = this.o.first();
        const page = this.o.shown();
        if (!first || !page || this.loading() || this.reloading() || this.o.loading()) return;
        this.loading.set(true);
        this.failed.set(false);
        // The list was loaded again meanwhile (another tab, search, refresh): this answer is for the old one.
        const stale = () => this.o.loading() || this.o.first() !== first;
        try {
            // Removed and changed items move the rest of the server's list up, so the next page counts only the
            // items still in it. It may repeat some that are shown: they are skipped.
            let next = Math.floor(this.matching(page) / this.o.pageSize) + 1;
            for (;;) {
                const got = await this.fetch(next, this.o.pageSize);
                if (stale()) return;
                const known = new Set(this.o.shown()!.items.map((i) => i.id));
                const fresh = got.items.filter((i) => !known.has(i.id));
                this.o.shown.update((p) => p && { ...p, items: [...p.items, ...fresh], totalCount: got.totalCount });
                if (next >= got.totalPages) this.ended.set(true);
                if (fresh.length > 0 || next >= got.totalPages) return;
                next++;
            }
        } catch {
            if (!stale()) this.failed.set(true);
        } finally {
            this.loading.set(false);
        }
    }

    // Everything on screen again, keeping the place. False: only one page is shown, or too much: reload the resource.
    reload(): boolean {
        const first = this.o.first();
        const count = this.o.shown()?.items.length ?? 0;
        const pages = Math.ceil(count / RELOAD_PAGE_SIZE);
        if (!first || count <= this.o.pageSize || pages > RELOAD_MAX_PAGES || this.loading() || this.reloading()) return false;
        this.reloading.set(true);
        this.failed.set(false);
        void Promise.all(Array.from({ length: pages }, (_, i) => this.fetch(i + 1, RELOAD_PAGE_SIZE)))
            .then((got) => {
                if (this.o.loading() || this.o.first() !== first) return;
                const items = new Map(got.flatMap((p) => p.items).map((i) => [i.id, i]));
                this.o.shown.update((p) => p && { ...p, items: [...items.values()], totalCount: got[0].totalCount });
                this.ended.set(false);
            })
            .catch(() => this.failed.set(true))
            .finally(() => this.reloading.set(false));
        return true;
    }

    private matching(page: Page<T>): number {
        return page.items.filter(this.o.matches).length;
    }

    private fetch(page: number, pageSize: number): Promise<Page<T>> {
        return firstValueFrom(this.o.http.get<Page<T>>(this.o.url, { params: { ...this.o.params(), page, pageSize } }));
    }
}

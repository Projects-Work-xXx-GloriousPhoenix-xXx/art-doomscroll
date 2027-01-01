import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { Params, Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { Category, CategoryCounts, MEDIA_TYPES, MediaType, MergeResult, PLATFORMS, Page, Platform, Stats, Work, WORK_STATUSES, WorkStatus } from '../../core/api.models';
import { ConflictCount, DuplicateCount } from '../../core/conflict-count';
import { MergeDialogComponent } from '../../shared/merge-dialog/merge-dialog.component';
import { SourceIconsComponent } from '../../shared/source-icons/source-icons.component';
import { workLinks } from '../../shared/source-icons/work-links';
import { RouterLink } from '@angular/router';
import { IconComponent, IconName } from '../../shared/icon/icon.component';
import { GROUPINGS, Grouping, WorkGroup, groupWorks, relativeDay, sortFor, toGrouping } from './grouping';
import { CategoryChange, CategoryDialogComponent, withChange } from './category-dialog.component';
import { CategoryMenuComponent } from './category-menu.component';
import { LibraryApi } from '../../core/library-api';
import { PendingRemovals, UNDO_MS } from '../../shared/pending-removals';
import { Selection } from '../../shared/selection';
import { BulkBarComponent } from '../../shared/bulk-bar/bulk-bar.component';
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

const PAGE_SIZE = 40;
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Tab {
    status: WorkStatus | null;
    label: string;
    // Hotkey: the label's first letter (unique on the page). Matched by physical key, so any layout works.
    key: string;
}

import { MediaBadgeComponent } from '../../shared/media-badge/media-badge.component';
@Component({
    selector: 'app-library',
    imports: [IconComponent, DatePipe, NgTemplateOutlet, ProxiedImagePipe, SearchBoxComponent, PaginatorComponent, LoadMoreComponent, RefreshButtonComponent, MediaBadgeComponent, MergeDialogComponent, RouterLink, SourceIconsComponent, BulkBarComponent, CompactCountPipe, CategoryMenuComponent, CategoryDialogComponent],
    host: {
        '(document:keydown)': 'onKeydown($event)',
        '(document:click)': 'onDocumentClick($event)',
        '(window:beforeunload)': 'warnIfRemovalPending($event)',
    },
    templateUrl: './library.component.html',
    styleUrl: './library.component.scss',
})
export default class LibraryComponent {
    private readonly router = inject(Router);
    private readonly api = inject(LibraryApi);
    private readonly conflicts = inject(ConflictCount);
    protected readonly duplicates = inject(DuplicateCount);

    constructor() {
        const host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
        // The smallest tile and the gap between columns come from the stylesheet (--tile-min, --group-gap): they
        // are smaller on phones.
        const measure = (width: number) => {
            const style = getComputedStyle(host);
            const tileMin = parseFloat(style.getPropertyValue('--tile-min')) || 170;
            const gap = parseFloat(style.getPropertyValue('--group-gap')) || 16;
            this.columns.set(Math.max(1, Math.floor((width + gap) / (tileMin + gap))));
        };
        // Read once after the first render (a ResizeObserver's first call waits for the tab to be shown), then on
        // every resize.
        afterNextRender(() => measure(host.getBoundingClientRect().width));
        const observer = new ResizeObserver(([entry]) => measure(entry.contentRect.width));
        observer.observe(host);
        inject(DestroyRef).onDestroy(() => observer.disconnect());
    }

    // Status buttons on a tile, in the extension's order and labels.
    protected readonly actions: { status: WorkStatus; icon: IconName; label: string }[] = [
        { status: 'Liked', icon: 'heart', label: 'Like' },
        { status: 'Queued', icon: 'clock', label: 'Later' },
        { status: 'Disliked', icon: 'cross', label: 'Dislike' },
    ];
    protected readonly undoSeconds = UNDO_MS / 1000;
    protected readonly removals = new PendingRemovals(inject(DestroyRef));
    // Select: bulk actions on many tiles (the bar at the bottom).
    protected readonly selection = new Selection<Work>();
    protected readonly bulkActions = this.actions.map((a) => ({ status: a.status, icon: a.icon, label: a.label }));
    // The works on screen in their order (the list, or the similar results), for Shift+click and Select page.
    protected readonly onScreen = computed<Work[]>(() => {
        const items = this.shown()?.items ?? [];
        return items.length > 0 ? items : (this.similar.value() ?? []);
    });
    // A failed change, shown above the grid until the next action.
    protected readonly actionError = signal<string | null>(null);
    // Report duplicate: the work the dialog is open for; then the merge just made, with its Undo.
    protected readonly mergeFor = signal<Work | null>(null);
    // Picking the other copy in the grid: a click on a tile picks it instead of opening it (search and pages work
    // meanwhile); then the dialog opens with both.
    protected readonly pickingFor = signal<Work | null>(null);
    protected readonly mergeOther = signal<Work | null>(null);
    protected readonly lastMerge = signal<MergeResult | null>(null);

    private readonly siteSettings = inject(SiteSettings);

    // Bound from the URL (?status=&q=&page=&artist=) by withComponentInputBinding.
    readonly status = input(null, { transform: toStatus });
    readonly q = input('', { transform: (v: string | undefined) => v ?? '' });
    readonly page = input(1, { transform: (v: string | undefined) => Math.max(Number(v) || 1, 1) });
    // Artist id from the Artists page ("N works ›"); anything that is not a GUID is ignored.
    readonly artist = input(null, { transform: (v: string | undefined) => (v && GUID.test(v) ? v : null) });
    // ?group=added|changed|artist|platform|category|none; without it, the last choice (kept with the account), else none.
    readonly groupParam = input(null, { alias: 'group', transform: toGrouping });

    // ?platform=Pixiv&type=Video: the Filter menu; one platform and one kind at most, combined with the rest.
    readonly platform = input(null, { transform: (v: string | undefined) => (PLATFORMS.includes(v as Platform) ? (v as Platform) : null) });
    readonly mediaType = input(null, { alias: 'type', transform: (v: string | undefined) => (MEDIA_TYPES.includes(v as MediaType) ? (v as MediaType) : null) });
    protected readonly platforms = PLATFORMS;
    protected readonly mediaTypes = MEDIA_TYPES;
    protected readonly filterMenuOpen = signal(false);
    protected readonly filtered = computed(() => !!this.platform() || !!this.mediaType());
    protected readonly filterLabel = computed(() => [this.platform(), this.mediaType()].filter(Boolean).join(' · '));
    // ?category=<id>, or none: works without any category. Its own pill and menu.
    readonly category = input(null, { transform: (v: string | undefined) => (v && (v === 'none' || GUID.test(v)) ? v : null) });
    protected readonly categoryMenuOpen = signal(false);
    // What the categories are counted over: the tab and the Filter menu.
    private readonly kindParams = computed(() => ({
        ...(this.platform() ? { platform: this.platform()! } : {}),
        ...(this.mediaType() ? { mediaType: this.mediaType()! } : {}),
    }));
    // The filters as API parameters (GET /works, /works/similar, /me/stats).
    private readonly filterParams = computed(() => ({
        ...this.kindParams(),
        ...(this.category() === 'none' ? { uncategorized: 'true' } : this.category() ? { categoryId: this.category()! } : {}),
    }));

    protected readonly groupings = GROUPINGS;
    protected readonly min = Math.min;
    protected readonly groupMenuOpen = signal(false);
    protected readonly groupLabel = computed(() => GROUPINGS.find((g) => g.value === this.group())?.label ?? '');
    // Grouped: the columns of the page-wide grid the groups sit on (a group of n works spans n of them, at most a
    // row), from the page's width, as many as the plain grid would have (tiles of at least TILE_MIN).
    protected readonly columns = signal(1);
    protected readonly relativeDay = relativeDay;
    protected readonly group = computed<Grouping>(() => this.groupParam() ?? toGrouping(this.siteSettings.group()) ?? 'none');

    protected readonly tabs: Tab[] = [null, ...WORK_STATUSES].map((status) => {
        const label = status ?? 'All';
        return { status, label, key: label.charAt(0) };
    });

    // The query and its kana spellings go as repeated ?search= ("mi" → mi, み, ミ); the API matches any of them.
    private readonly listParams = computed(() => {
        const search = searchVariants(this.q());
        return {
            sort: sortFor(this.group()),
            ...(this.status() ? { status: this.status()! } : {}),
            ...(search.length > 0 ? { search } : {}),
            ...(this.artist() ? { artistId: this.artist()! } : {}),
            ...this.filterParams(),
        };
    });
    // Infinite scroll always starts from the first page.
    private readonly firstPage = computed(() => (this.infinite() ? 1 : this.page()));

    protected readonly works = httpResource<Page<Work>>(() => ({
        url: `${environment.apiUrl}/works`,
        params: { page: this.firstPage(), pageSize: PAGE_SIZE, ...this.listParams() },
    }));

    // Grouped, from page 2 on: the last work of the previous page (page = its position, pageSize 1), so the first
    // group of this page can say "continued" when it began there.
    private readonly previousLast = httpResource<Page<Work>>(() => {
        if (this.group() === 'none' || this.firstPage() < 2) return undefined;
        return {
            url: `${environment.apiUrl}/works`,
            params: { page: (this.firstPage() - 1) * PAGE_SIZE, pageSize: 1, ...this.listParams() },
        };
    });

    // The page's works in groups (consecutive works with the same day or artist), or null when not grouping.
    protected readonly groups = computed<WorkGroup[] | null>(() => {
        const group = this.group();
        const items = this.shown()?.items;
        if (group === 'none' || !items) return null;
        const before = this.previousLast.hasValue() ? (this.previousLast.value().items[0] ?? null) : null;
        return groupWorks(items, group, before);
    });

    // The previous page stays on screen while the next one loads.
    protected readonly shown = linkedSignal<Page<Work> | undefined, Page<Work> | undefined>({
        source: () => (this.works.hasValue() ? this.works.value() : undefined),
        computation: (current, previous) => current ?? previous?.value,
    });

    // Infinite scroll (Settings → Lists): the next pages are appended to `shown`.
    protected readonly infinite = this.siteSettings.infinite;
    protected readonly list = new InfiniteList<Work>({
        http: inject(HttpClient),
        url: `${environment.apiUrl}/works`,
        pageSize: PAGE_SIZE,
        params: () => this.listParams(),
        first: () => (this.works.hasValue() ? this.works.value() : undefined),
        loading: () => this.works.isLoading(),
        shown: this.shown,
        matches: (work) => {
            const category = this.category();
            if (category && !(category === 'none' ? work.categories.length === 0 : work.categories.some((c) => c.id === category))) return false;
            return !this.status() || work.status === this.status() || work.sources.some((s) => s.status === this.status());
        },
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
                ...this.filterParams(),
            },
        };
    });

    // The tab counts follow the filter (not the search or the artist).
    protected readonly stats = httpResource<Stats>(() => ({ url: `${environment.apiUrl}/me/stats`, params: this.filterParams() }));

    // Asked for when the menu opens, or to name the category in the URL; the last answer stays while the next loads.
    protected readonly categories = httpResource<CategoryCounts>(() =>
        this.categoryMenuOpen() || this.category() ? {
            url: `${environment.apiUrl}/categories`,
            params: { ...(this.status() ? { status: this.status()! } : {}), ...this.kindParams() },
        } : undefined);
    protected readonly categoryCounts = linkedSignal<CategoryCounts | undefined, CategoryCounts | undefined>({
        source: () => (this.categories.hasValue() ? this.categories.value() : undefined),
        computation: (current, previous) => current ?? previous?.value,
    });
    // The chosen one; null when it has no works on this tab (only my own are listed then) and none was seen before.
    protected readonly currentCategory = linkedSignal<Category | undefined, Category | null>({
        source: () => this.categoryCounts()?.categories.find((c) => c.id === this.category())
            ?? this.shown()?.items.flatMap((w) => w.categories).find((c) => c.id === this.category()),
        computation: (found, previous) => found ?? (previous?.value?.id === this.category() ? previous.value : null),
    });
    protected readonly categoryLabel = computed(() =>
        this.category() === 'none' ? 'None' : (this.currentCategory()?.name ?? '…'));
    // My own category's Rename and Delete, above its works.
    protected readonly ownEdit = linkedSignal<string | null, 'rename' | 'delete' | null>({
        source: () => this.category(), computation: () => null,
    });
    protected readonly ownError = signal<string | null>(null);
    protected readonly ownBusy = signal(false);

    // The categories dialog: of one work (the line under its title) or of the selected ones.
    protected readonly categoriesOf = signal<Work[] | null>(null);
    private categoriesChanged = false;

    protected count(status: WorkStatus | null): number | null {
        const stats = this.stats.value();
        if (!stats) return null;
        return status ? stats.works[status] : Object.values(stats.works).reduce((sum, n) => sum + n, 0);
    }

    // Tab hotkeys (Library: A L Q D, Artists: A W Q S) switch the tab like a click.
    protected onKeydown(event: KeyboardEvent): void {
        if (this.categoriesOf()) {
            if (event.key === 'Escape') this.closeCategories();
            return;
        }
        if (event.key === 'Escape' && this.categoryMenuOpen()) {
            this.categoryMenuOpen.set(false);
            return;
        }
        if (event.key === 'Escape' && this.pickingFor() && !this.mergeFor()) {
            this.pickingFor.set(null);
            return;
        }
        if (event.key === 'Escape' && this.groupMenuOpen()) {
            this.groupMenuOpen.set(false);
            return;
        }
        if (event.key === 'Escape' && this.filterMenuOpen()) {
            this.filterMenuOpen.set(false);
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
        this.reloadList();
        this.similar.reload();
        this.stats.reload();
        this.categories.reload();
    }

    private reloadList(): void {
        if (!this.infinite() || !this.list.reload()) this.works.reload();
    }

    // The tile keeps its place with the new badge even when it no longer fits the tab (Liked on the Queued tab):
    // the grid does not jump under the cursor. It leaves on the next load (refresh, page, tab). Counts reload.
    protected async changeStatus(work: Work, status: WorkStatus): Promise<void> {
        if ((work.status === status && !work.conflict) || this.removals.has(work.id)) return;
        const before = work.status;
        this.actionError.set(null);
        // The status is the whole merged work's: every source gets it, and a conflict is settled.
        const sources = work.sources;
        this.patchWork(work.id, { status, conflict: false, sources: sources.map((s) => ({ ...s, status })) });
        try {
            await this.api.setWorkStatus(work.id, status);
            this.stats.reload();
            if (work.conflict) void this.conflicts.refresh();
        } catch {
            this.patchWork(work.id, { status: before, conflict: work.conflict, sources });
            this.actionError.set(`Couldn't change “${work.title ?? 'Untitled'}”. Try again.`);
        }
    }

    protected remove(work: Work): void {
        this.actionError.set(null);
        this.removals.schedule(work.id, async () => {
            try {
                await this.api.deleteWork(work.id, true);
                void this.duplicates.refresh();
                this.dropWork(work.id);
                this.stats.reload();
            } catch {
                this.actionError.set(`Couldn't remove “${work.title ?? 'Untitled'}”. Try again.`);
            }
        });
    }

    // After Report duplicate: the list again (the two tiles are one now), the counts, the Conflicts link.
    // A merged work's sources for the icons, the main first.
    protected readonly sourceLinks = workLinks;

    // ⧉: picking the other copy in the grid; a merged work opens the dialog with its copies (Split off) instead.
    protected startMerge(work: Work): void {
        this.mergeOther.set(null);
        if (work.sources.length > 1) this.mergeFor.set(work);
        else this.pickingFor.set(work);
    }

    // From the dialog: paste a link instead of picking.
    protected mergeByLink(): void {
        const work = this.pickingFor();
        this.pickingFor.set(null);
        this.mergeOther.set(null);
        this.mergeFor.set(work);
    }

    // From the dialog's "pick it in the library": back to picking.
    protected pickInLibrary(): void {
        const work = this.mergeFor();
        this.mergeFor.set(null);
        this.mergeOther.set(null);
        this.pickingFor.set(work);
    }

    // A click on a tile while picking: that tile is the other copy (not the work itself, nor one already merged
    // with it).
    protected onTileClick(event: MouseEvent, work: Work): void {
        if (this.selection.active()) {
            event.preventDefault();
            if (!this.removals.has(work.id)) this.selection.toggle(work, event.shiftKey, this.onScreen());
            return;
        }
        const from = this.pickingFor();
        if (!from) return;
        event.preventDefault();
        if (work.id === from.id) return;
        this.mergeOther.set(work);
        this.mergeFor.set(from);
    }

    protected closeMerge(): void {
        this.mergeFor.set(null);
        this.mergeOther.set(null);
        this.pickingFor.set(null);
    }

    protected onMerged(result: MergeResult): void {
        this.mergeFor.set(null);
        this.mergeOther.set(null);
        this.pickingFor.set(null);
        this.lastMerge.set(result);
        this.refresh();
        void this.conflicts.refresh();
        void this.duplicates.refresh();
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
        this.closeMerge();
        this.selection.start();
    }

    // The bar's status buttons: every selected work gets it (a merged one: all its sources), as on a tile.
    protected async bulkStatus(status: string): Promise<void> {
        const works = [...this.selection.items().values()];
        if (works.length === 0) return;
        const next = status as WorkStatus;
        this.actionError.set(null);
        for (const w of works) {
            this.patchWork(w.id, { status: next, conflict: false, sources: w.sources.map((s) => ({ ...s, status: next })) });
        }
        this.selection.clear();
        try {
            await this.api.setWorkStatuses(works.map((w) => w.id), next);
            if (works.some((w) => w.conflict)) void this.conflicts.refresh();
        } catch {
            this.actionError.set(`Couldn't change ${works.length === 1 ? 'the work' : works.length + ' works'}. Try again.`);
            this.reloadList();
        }
        this.stats.reload();
    }

    protected categoryNames(work: Work): string {
        return work.categories.map((c) => c.name).join(', ');
    }

    protected selectedCategories(): void {
        const works = [...this.selection.items().values()];
        if (works.length > 0) this.categoriesOf.set(works);
    }

    // As after a status change, the tiles stay where they are until the next load.
    protected onCategoryChange(change: CategoryChange): void {
        const ids = new Set(change.workIds);
        const apply = (items: Work[]) => items.map((w) => (ids.has(w.id) ? { ...w, categories: withChange(w.categories, change) } : w));
        this.shown.update((page) => (page ? { ...page, items: apply(page.items) } : page));
        if (this.similar.hasValue()) this.similar.set(apply(this.similar.value()));
        this.categoriesOf.update((works) => works && apply(works));
        this.categoriesChanged = true;
    }

    protected closeCategories(): void {
        this.categoriesOf.set(null);
        if (!this.categoriesChanged) return;
        this.categoriesChanged = false;
        this.selection.clear();
        this.categories.reload();
        this.stats.reload();
        // The works may belong to other groups now.
        if (this.group() === 'category') this.reloadList();
    }

    protected async renameCategory(name: string): Promise<void> {
        const category = this.currentCategory();
        if (!category || this.ownBusy() || !name.trim()) return;
        this.ownBusy.set(true);
        this.ownError.set(null);
        try {
            await this.api.renameCategory(category.id, name.trim());
            this.ownEdit.set(null);
            this.refresh();
        } catch (e) {
            const taken = e instanceof HttpErrorResponse && e.status === 409;
            this.ownError.set(taken ? 'You already have a category with this name.' : 'Couldn’t rename it. Try again.');
        } finally {
            this.ownBusy.set(false);
        }
    }

    protected async deleteCategory(): Promise<void> {
        const category = this.currentCategory();
        if (!category || this.ownBusy()) return;
        this.ownBusy.set(true);
        this.ownError.set(null);
        try {
            await this.api.deleteCategory(category.id);
            this.setCategory(null);
        } catch {
            this.ownError.set('Couldn’t delete it. Try again.');
        } finally {
            this.ownBusy.set(false);
        }
    }

    protected editOwn(edit: 'rename' | 'delete' | null): void {
        this.ownError.set(null);
        this.ownEdit.set(edit);
    }

    // Remove: one request for all of them, after the usual Undo time.
    protected bulkRemove(): void {
        const ids = this.selection.ids();
        if (ids.length === 0) return;
        this.actionError.set(null);
        this.selection.clear();
        this.removals.scheduleMany(ids, async (fresh) => {
            try {
                await this.api.deleteWorks(fresh);
                void this.duplicates.refresh();
                for (const id of fresh) this.dropWork(id);
                this.stats.reload();
            } catch {
                this.actionError.set(`Couldn't remove ${fresh.length === 1 ? 'the work' : fresh.length + ' works'}. Try again.`);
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

    // A click outside the Group, Filter or Category menu closes it.
    protected onDocumentClick(event: MouseEvent): void {
        const target = event.target as Element | null;
        if (this.groupMenuOpen() && !target?.closest('.group-menu-wrap')) this.groupMenuOpen.set(false);
        if (this.filterMenuOpen() && !target?.closest('.kind-menu-wrap')) this.filterMenuOpen.set(false);
        if (this.categoryMenuOpen() && !target?.closest('.category-menu-wrap')) this.categoryMenuOpen.set(false);
    }

    // The menu stays open, so both can be set in a row.
    protected setPlatform(platform: Platform | null): void {
        this.navigate({ platform, page: null });
    }

    protected setMediaType(type: MediaType | null): void {
        this.navigate({ type, page: null });
    }

    protected clearFilter(): void {
        this.navigate({ platform: null, type: null, category: null, page: null });
    }

    protected setCategory(category: string | null): void {
        this.categoryMenuOpen.set(false);
        this.navigate({ category, page: null });
    }

    protected setGroup(group: Grouping): void {
        this.groupMenuOpen.set(false);
        this.siteSettings.set({ group });
        this.navigate({ group, page: null });
    }

    // "All works ›" in an artist group: the artist filter, as from the Artists page.
    protected filterArtist(id: string): void {
        this.navigate({ artist: id, page: null });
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

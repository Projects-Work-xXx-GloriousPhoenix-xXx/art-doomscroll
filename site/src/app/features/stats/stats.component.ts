import { httpResource } from '@angular/common/http';
import { DatePipe, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, afterRenderEffect, computed, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/icon/icon.component';
import { environment } from '../../../environments/environment';
import { ARTIST_STATUSES, ArtistStatus, Stats, StatsOverview, WORK_STATUSES, WorkStatus } from '../../core/api.models';
import { ProxiedImagePipe } from '../../shared/proxied-image.pipe';
import { RefreshButtonComponent } from '../../shared/refresh-button/refresh-button.component';

const WEEKS = 53;
const DAY_MS = 86_400_000;

interface Counts { liked: number; queued: number; disliked: number; total: number }
interface HeatCell { date: string; counts: Counts; level: number; future: boolean }
interface Month { key: string; label: string; counts: Counts }

// Platforms in a fixed order, each with its own color (validated in this order, neighbors in the donut told apart
// with color blindness too); a color follows the platform, whatever else is in the library. Others are gray.
const PLATFORM_ORDER = ['Pixiv', 'X', 'Danbooru', 'ArtStation', 'DeviantArt'];
const DONUT_R = 52;
const DONUT_C = 2 * Math.PI * DONUT_R;
const DONUT_GAP = 2;
// Rows of the UpSet chart before the rest folds into one "+N more" row (5 platforms make up to 31 sets).
const COMBO_ROWS = 8;

interface Slice { platform: string; works: number; percent: number; dash: string; offset: number }
interface ComboRow { platforms: Set<string>; label: string; works: number; merged: number }

// For the share bars: a status, its count and its share of the total (percent).
interface Share<S> { status: S; count: number; percent: number }

// The Statistics page: what the library holds and how it grew. Counts by status from /me/stats, the rest from
// /me/stats/overview (local days: the browser's UTC offset goes with the request).
@Component({
    selector: 'app-stats',
    imports: [IconComponent, DatePipe, DecimalPipe, NgTemplateOutlet, RouterLink, ProxiedImagePipe, RefreshButtonComponent],
    templateUrl: './stats.component.html',
    styleUrl: './stats.component.scss',
})
export default class StatsComponent {
    protected readonly stats = httpResource<Stats>(() => `${environment.apiUrl}/me/stats`);
    protected readonly overview = httpResource<StatsOverview>(() => ({
        url: `${environment.apiUrl}/me/stats/overview`,
        params: { tzOffset: -new Date().getTimezoneOffset() },
    }));

    // A year of weeks is wider than a phone: the heatmap scrolls sideways, and opens at its end (the recent weeks).
    private readonly heatmapScroll = viewChild<ElementRef<HTMLElement>>('heatmapScroll');

    constructor() {
        afterRenderEffect(() => {
            this.heatmap();
            const el = this.heatmapScroll()?.nativeElement;
            if (el) el.scrollLeft = el.scrollWidth;
        });
    }

    protected readonly weekdays = ['Mon', '', 'Wed', '', 'Fri', '', ''];

    protected readonly totalWorks = computed(() => sum(Object.values(this.stats.value()?.works ?? {})));
    protected readonly totalArtists = computed(() => sum(Object.values(this.stats.value()?.artists ?? {})));

    protected readonly workShares = computed(() => shares(WORK_STATUSES, this.stats.value()?.works));
    protected readonly artistShares = computed(() => shares(ARTIST_STATUSES, this.stats.value()?.artists));

    protected readonly likedPercent = computed(() => this.workShares().find((s) => s.status === 'Liked')?.percent ?? 0);

    // Days since the first work was added (1 on the first day).
    protected readonly daysCollecting = computed(() => {
        const first = this.overview.value()?.firstAddedAt;
        return first ? Math.floor((Date.now() - Date.parse(first)) / DAY_MS) + 1 : 0;
    });

    private readonly byDate = computed(() => {
        const map = new Map<string, Counts>();
        for (const d of this.overview.value()?.days ?? []) {
            map.set(d.date, { liked: d.liked, queued: d.queued, disliked: d.disliked, total: d.liked + d.queued + d.disliked });
        }
        return map;
    });

    protected readonly busiestDay = computed(() => {
        let best: { date: string; total: number } | null = null;
        for (const [date, c] of this.byDate()) if (!best || c.total > best.total) best = { date, total: c.total };
        return best;
    });

    // The last 53 weeks as columns of 7 days (Monday first), the current week last. Levels 0–4 by count:
    // thresholds from the busiest day, so one huge day (an import) does not wash the rest out to one shade.
    protected readonly heatmap = computed(() => {
        const days = this.byDate();
        const today = startOfDay(new Date());
        const monday = new Date(today);
        monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - (WEEKS - 1) * 7);
        const totals = [...days.values()].map((c) => c.total).filter((n) => n > 0).sort((a, b) => a - b);
        const level = (n: number) => {
            if (n === 0) return 0;
            const rank = totals.findIndex((t) => t >= n) / Math.max(totals.length - 1, 1);
            return rank < 0.25 ? 1 : rank < 0.5 ? 2 : rank < 0.85 ? 3 : 4;
        };
        const weeks: HeatCell[][] = [];
        const months: { label: string; week: number }[] = [];
        for (let w = 0; w < WEEKS; w++) {
            const week: HeatCell[] = [];
            for (let d = 0; d < 7; d++) {
                const date = new Date(monday);
                date.setDate(monday.getDate() + w * 7 + d);
                const key = isoDate(date);
                const counts = days.get(key) ?? empty();
                week.push({ date: key, counts, level: level(counts.total), future: date > today });
                if (date.getDate() === 1 && date <= today) {
                    months.push({ label: date.toLocaleString('en', { month: 'short' }), week: w });
                }
            }
            weeks.push(week);
        }
        return { weeks, months, total: sum([...days.entries()].filter(([k]) => k >= isoDate(monday)).map(([, c]) => c.total)) };
    });

    // Works added per month, from the first month to this one (empty months included).
    protected readonly months = computed(() => {
        const first = this.overview.value()?.firstAddedAt;
        if (!first) return [] as Month[];
        const byMonth = new Map<string, Counts>();
        for (const [date, c] of this.byDate()) {
            const key = date.slice(0, 7);
            const m = byMonth.get(key) ?? empty();
            byMonth.set(key, add(m, c));
        }
        const result: Month[] = [];
        const cursor = new Date(Date.parse(first));
        cursor.setDate(1);
        const end = new Date();
        while (cursor <= end || result.length === 0) {
            const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
            result.push({
                key,
                label: cursor.toLocaleString('en', { month: 'short', ...(cursor.getMonth() === 0 || result.length === 0 ? { year: '2-digit' } : {}) }),
                counts: byMonth.get(key) ?? empty(),
            });
            cursor.setMonth(cursor.getMonth() + 1);
        }
        return result.slice(-24);
    });
    protected readonly monthMax = computed(() => Math.max(1, ...this.months().map((m) => m.counts.total)));

    // Copies by platform as donut slices (stroke dashes on one circle, 2px gaps between them).
    protected readonly slices = computed(() => {
        const sources = [...(this.overview.value()?.sources ?? [])].sort((a, b) => platformRank(a.platform) - platformRank(b.platform));
        const total = sum(sources.map((s) => s.works));
        let start = 0;
        return sources.map((s): Slice => {
            const length = total > 0 ? (s.works / total) * DONUT_C : 0;
            const gap = sources.length > 1 ? Math.min(DONUT_GAP, length / 2) : 0;
            const slice = { platform: s.platform, works: s.works, percent: total > 0 ? (s.works / total) * 100 : 0,
                dash: `${length - gap} ${DONUT_C - length + gap}`, offset: -start };
            start += length;
            return slice;
        });
    });
    protected readonly copies = computed(() => sum(this.slices().map((s) => s.works)));
    protected readonly donut = { r: DONUT_R, c: DONUT_C };

    // The platforms works are saved from, as an UpSet chart: a row per set of platforms (dots in the platforms'
    // columns, joined), the bar its works, the merged part brighter.
    protected readonly comboPlatforms = computed(() =>
        [...new Set((this.overview.value()?.combinations ?? []).flatMap((c) => c.platforms))].sort((a, b) => platformRank(a) - platformRank(b)));
    protected readonly combos = computed(() =>
        (this.overview.value()?.combinations ?? []).map((c): ComboRow => ({
            platforms: new Set(c.platforms),
            label: [...c.platforms].sort((a, b) => platformRank(a) - platformRank(b)).join(' + '),
            works: c.works,
            merged: c.merged,
        })));
    // The biggest sets; the rest behind one row that unfolds them (folded again on refresh). Folding only pays
    // off for two rows or more, so one extra row is shown as is.
    protected readonly combosOpen = signal(false);
    protected readonly shownCombos = computed(() => {
        const all = this.combos();
        return this.combosOpen() || all.length <= COMBO_ROWS + 1 ? all : all.slice(0, COMBO_ROWS);
    });
    protected readonly foldedCombos = computed(() => {
        const rest = this.combos().length > COMBO_ROWS + 1 ? this.combos().slice(COMBO_ROWS) : [];
        return { count: rest.length, works: sum(rest.map((c) => c.works)) };
    });
    protected readonly comboMax = computed(() => Math.max(1, ...this.combos().map((c) => c.works)));
    protected readonly mergedWorks = computed(() => sum(this.combos().map((c) => c.merged)));

    // The span of a combination's dots (first to last platform column, in percent of the dot area), for the line
    // that joins them.
    protected comboSpan(c: ComboRow): { left: number; width: number } | null {
        const cols = this.comboPlatforms().map((p, i) => (c.platforms.has(p) ? i : -1)).filter((i) => i >= 0);
        if (cols.length < 2) return null;
        const step = 100 / this.comboPlatforms().length;
        return { left: (cols[0] + 0.5) * step, width: (cols[cols.length - 1] - cols[0]) * step };
    }

    protected readonly hoveredSlice = signal<Slice | null>(null);
    protected readonly hoveredCombo = signal<ComboRow | null>(null);

    protected readonly topMax = computed(() => Math.max(1, ...(this.overview.value()?.topArtists ?? []).map((a) => a.works)));

    // The heatmap day or the month under the pointer, shown in the line under the chart.
    protected readonly hoveredDay = signal<HeatCell | null>(null);
    protected readonly hoveredMonth = signal<Month | null>(null);

    protected refresh(): void {
        this.combosOpen.set(false);
        this.stats.reload();
        this.overview.reload();
    }

    protected percent(part: number, whole: number): number {
        return whole > 0 ? (part / whole) * 100 : 0;
    }
}

function shares<S extends WorkStatus | ArtistStatus>(order: readonly S[], counts: Record<S, number> | undefined): Share<S>[] {
    const total = counts ? sum(order.map((s) => counts[s])) : 0;
    return order.map((status) => {
        const count = counts?.[status] ?? 0;
        return { status, count, percent: total > 0 ? (count / total) * 100 : 0 };
    });
}

function platformRank(p: string): number {
    const i = PLATFORM_ORDER.indexOf(p);
    return i < 0 ? PLATFORM_ORDER.length : i;
}

function sum(values: number[]): number {
    return values.reduce((a, b) => a + b, 0);
}

function empty(): Counts {
    return { liked: 0, queued: 0, disliked: 0, total: 0 };
}

function add(a: Counts, b: Counts): Counts {
    return { liked: a.liked + b.liked, queued: a.queued + b.queued, disliked: a.disliked + b.disliked, total: a.total + b.total };
}

function startOfDay(d: Date): Date {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

// Local date as yyyy-mm-dd (the API's days are local too).
function isoDate(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

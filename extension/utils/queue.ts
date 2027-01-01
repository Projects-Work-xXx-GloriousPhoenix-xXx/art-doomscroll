import { sendMessage, type Category } from '@/utils/messaging';
import type { Platform } from '@/utils/types';
import { isNotSignedIn } from '@/utils/errors';
import { onLibraryChange, type LibraryChange } from '@/utils/library-events';
import { getState, setState, type PageState, type QueueFilter, type QueueItem } from '@/utils/state';
import { storage } from 'wxt/utils/storage';
import { getSettings } from '@/utils/settings';

const QUEUE_PAGE = 100;
// The server may be starting (a deploy, Render's free plan after a pause: up to a minute): asked again after these.
const RETRY_MS = [2_000, 5_000, 10_000, 20_000];

// The last known queue per platform, so a new page (every queue step is a full page load) shows the bar at once
// and refreshes it in the background. Cleared by the background on sign-out.
export const QUEUE_CACHE_KEY = 'local:queueCache';
// The part of the queue chosen on each platform (the ▾ menu), in this browser; cleared with the cache.
export const QUEUE_FILTER_KEY = 'local:queueFilter';
const filterItem = storage.defineItem<Partial<Record<Platform, QueueFilter>>>(QUEUE_FILTER_KEY, { fallback: {} });
const filterKey = (f: QueueFilter) => (f.kind === 'category' ? f.id : f.kind);
let filterRead = false;

interface CachedQueue {
    // The filter it was loaded with; none: all.
    filter?: string;
    items: QueueItem[];
    total: number;
}
const queueCache = storage.defineItem<Partial<Record<Platform, CachedQueue>>>(QUEUE_CACHE_KEY, { fallback: {} });

let loadSeq = 0;

// Queued works, oldest first (or newest, in the settings). Loaded on every page; later changes are applied locally:
// a decided work is marked done (keeps its place, so "next" stays the one after it), a newly queued one reloads.
export async function loadQueue(platform: Platform): Promise<void> {
    if (getState().signedOut) {
        filterRead = false;
        setState({ queue: { kind: 'idle' }, queueFilter: { kind: 'all' } });
        return;
    }

    // Several loads can overlap (navigation, sign-in, a newly queued work): only the latest one writes state.
    const seq = ++loadSeq;

    if (!filterRead) {
        const saved = (await filterItem.getValue().catch(() => ({})) as Partial<Record<Platform, QueueFilter>>)[platform];
        if (seq !== loadSeq) return;
        filterRead = true;
        if (saved) setState({ queueFilter: saved });
    }
    const filter = getState().queueFilter;

    if (getState().queue.kind !== 'ready') {
        const cached = (await queueCache.getValue().catch(() => ({})) as Partial<Record<Platform, CachedQueue>>)[platform];
        if (seq === loadSeq && getState().queue.kind !== 'ready') {
            setState({
                queue: cached && (cached.filter ?? 'all') === filterKey(filter)
                    ? { kind: 'ready', items: cached.items, done: [], total: cached.total }
                    : { kind: 'loading' },
            });
        }
    }

    for (let attempt = 0; ; attempt++) {
        try {
            const page = await sendMessage('listWorks', {
                platform, status: 'Queued', sort: getSettings().queueOrder, pageSize: QUEUE_PAGE,
                ...(filter.kind === 'category' ? { categoryId: filter.id } : filter.kind === 'none' ? { uncategorized: true } : {}),
            });
            if (seq !== loadSeq) return;
            const items = page.items.map(({ externalId, url }) => ({ externalId, url }));
            setState({ queue: { kind: 'ready', items, done: [], total: page.totalCount } });
            await saveCache(platform, items, page.totalCount);
            return;
        } catch (e) {
            if (seq !== loadSeq) return;
            if (isNotSignedIn(e)) {
                setState({ signedOut: true, queue: { kind: 'idle' } });
                return;
            }
            const delay = RETRY_MS[attempt];
            if (delay === undefined) {
                // The last known queue, if there is one, stays usable.
                if (getState().queue.kind !== 'ready') setState({ queue: { kind: 'error' } });
                return;
            }
            await new Promise((resolve) => setTimeout(resolve, delay));
            if (seq !== loadSeq) return;
        }
    }
}

// Goes through this part of the queue from now on, on this platform.
export async function setQueueFilter(platform: Platform, filter: QueueFilter): Promise<void> {
    filterRead = true;
    setState({ queueFilter: filter, queue: { kind: 'loading' } });
    await filterItem.getValue().then((all) => filterItem.setValue({ ...all, [platform]: filter })).catch(() => {});
    await loadQueue(platform);
}

// The open work got or lost a category by hand: it joins the chosen part of the queue, or leaves it as a decided one
// does ("next" stays the one after it).
export function applyCategories(platform: Platform, externalId: string, categories: Category[]): void {
    const { queueFilter: filter, save } = getState();
    if (filter.kind === 'all' || save.kind !== 'saved' || save.status !== 'Queued') return;
    const belongs = filter.kind === 'none' ? categories.length === 0 : categories.some((c) => c.id === filter.id);
    applyChange({ kind: 'work', externalId, status: belongs ? 'Queued' : null, source: 'extension' }, platform);
}

// The queued work `step` places from the current one, skipping decided ones; wraps around.
// Not on a queued work: next is the first, previous the last. Null if there is nowhere to go.
export function queueNeighbour(s: PageState, step: 1 | -1): QueueItem | null {
    if (s.queue.kind !== 'ready') return null;
    const { items, done } = s.queue;
    const currentId = s.work?.externalId;
    const isOpen = (w: QueueItem) => !done.includes(w.externalId) && w.externalId !== currentId;

    const index = items.findIndex((w) => w.externalId === currentId);
    if (index === -1) {
        const open = items.filter(isOpen);
        return (step === 1 ? open[0] : open[open.length - 1]) ?? null;
    }

    const length = items.length;
    for (let i = 1; i < length; i++) {
        const candidate = items[(((index + step * i) % length) + length) % length]!;
        if (isOpen(candidate)) return candidate;
    }
    return null;
}

// The open work is from the loaded queue, still open or already decided on this page.
export function isQueuedWorkOpen(s: PageState): boolean {
    if (s.queue.kind !== 'ready' || !s.work) return false;
    const currentId = s.work.externalId;
    return s.queue.items.some((w) => w.externalId === currentId);
}

// 1-based position of the current work among the works still in the queue, or null if it is not one of them.
export function queuePosition(s: PageState): number | null {
    if (s.queue.kind !== 'ready' || !s.work) return null;
    const { items, done } = s.queue;
    const currentId = s.work.externalId;
    const open = items.filter((w) => !done.includes(w.externalId));
    const index = open.findIndex((w) => w.externalId === currentId);
    return index === -1 ? null : index + 1;
}

export async function openQueued(platform: Platform, step: 1 | -1): Promise<void> {
    if (getState().signedOut) return;
    if (getState().queue.kind !== 'ready') {
        await loadQueue(platform);
    }
    const target = queueNeighbour(getState(), step);
    if (target) location.assign(target.url);
}

// Keeps the loaded queue in sync with library changes made on this page. Returns the unsubscribe function.
export function watchQueue(platform: Platform): () => void {
    return onLibraryChange((change) => applyChange(change, platform));
}

function applyChange(change: LibraryChange, platform: Platform) {
    if (change.kind !== 'work') return;
    const queue = getState().queue;
    if (queue.kind !== 'ready') return;

    const id = change.externalId;
    const known = queue.items.some((w) => w.externalId === id);
    const isDone = queue.done.includes(id);

    if (change.status === 'Queued') {
        if (known && isDone) {
            const done = queue.done.filter((d) => d !== id);
            setState({ queue: { ...queue, done, total: queue.total + 1 } });
            saveCache(platform, open(queue.items, done), queue.total + 1);
        } else if (!known) {
            loadQueue(platform);
        }
        return;
    }

    if (known && !isDone) {
        const done = [...queue.done, id];
        const total = Math.max(queue.total - 1, 0);
        setState({ queue: { ...queue, done, total } });
        saveCache(platform, open(queue.items, done), total);
    }
}

function open(items: QueueItem[], done: string[]): QueueItem[] {
    return items.filter((w) => !done.includes(w.externalId));
}

// The cache keeps only works still in the queue: decided ones would show up as queued on the next page.
async function saveCache(platform: Platform, items: QueueItem[], total: number): Promise<void> {
    try {
        const all = await queueCache.getValue();
        await queueCache.setValue({ ...all, [platform]: { items, total, filter: filterKey(getState().queueFilter) } });
    } catch (err) {
        console.warn('[art-doomscroll] queue: failed to save the cache', err);
    }
}

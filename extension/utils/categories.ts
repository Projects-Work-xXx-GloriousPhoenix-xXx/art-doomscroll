import { sendMessage, type Category } from '@/utils/messaging';
import { applyCategories } from '@/utils/queue';
import { getState, setState, subscribe, type PageState } from '@/utils/state';
import type { WorkPayload } from '@/utils/pixiv/api';

// The open work's categories (docs/categories.md), once it is in my library: loaded after a save, with the page's tags
// sent if the server has none of this work yet.

// The server asks what new tags mean after the save, which takes it a few seconds: looked at again after these.
const ASK_AGAIN_MS = [3_000, 7_000];

const ORDER: Record<Category['kind'], number> = { Own: 0, Character: 1, Series: 2 };

// What a work page's lookup says, for setState: null if the tags have to be sent first (watchCategories does).
export function categoriesFrom(work: { categories?: Category[]; needsTags?: boolean } | null): Category[] | null {
    return work?.needsTags ? null : work?.categories ?? null;
}

// For every platform, from the panel. Returns the unsubscribe function.
export function watchCategories(): () => void {
    let loading: string | null = null;
    return subscribe((s) => {
        const key = s.categories === null && !s.signedOut ? savedKey(s) : null;
        if (!key) {
            // Another work, or removed: saving it again loads again.
            if (loading !== savedKey(s)) loading = null;
            return;
        }
        if (key === loading) return;
        loading = key;
        // Not inside the listener: load() changes the state.
        queueMicrotask(() => void load(s.work!, () => savedKey(getState()) !== key));
    });
}

function savedKey(s: PageState): string | null {
    return s.work && s.save.kind === 'saved' ? `${s.work.externalId}:${s.save.workId}` : null;
}

async function load(work: WorkPayload, isStale: () => boolean) {
    const lookup = async () => (await sendMessage('lookupWork', {
        platform: work.platform, externalId: work.externalId, artistExternalId: work.artist.externalId,
    })).work;
    try {
        let found = await lookup();
        if (isStale()) return;
        if (found?.needsTags && work.tags && !getState().missing) {
            // No status: it stays as it is.
            await sendMessage('saveWork', { work });
            found = await lookup();
            if (isStale()) return;
        }
        setState({ categories: found?.categories ?? [] });
        if (!work.tags?.length) return;
        for (const delay of ASK_AGAIN_MS) {
            // Some already, or the user is adding them.
            if (getState().categories?.length) return;
            await new Promise((resolve) => setTimeout(resolve, delay));
            if (isStale()) return;
            found = await lookup();
            if (isStale()) return;
            if (found?.categories?.length && !getState().categories?.length) setState({ categories: found.categories });
        }
    } catch {
        // The work is saved anyway: without categories this time.
        if (!isStale() && getState().categories === null) setState({ categories: [] });
    }
}

// Adds (by id, or by name) or takes off. Returns an error to show, or null.
export async function changeCategory(change: { categoryId?: string; name?: string; remove?: boolean }): Promise<string | null> {
    const { work, save } = getState();
    if (!work || save.kind !== 'saved') return null;
    const { workId } = save;
    try {
        const category = await sendMessage('changeCategory', { workId, ...change });
        const s = getState();
        if (s.work?.externalId !== work.externalId || s.save.kind !== 'saved') return null;
        const others = (s.categories ?? []).filter((c) => c.id !== category.id);
        const categories = change.remove ? others : [...others, category].sort(byKindAndName);
        setState({ categories });
        applyCategories(work.platform, work.externalId, categories);
        return null;
    } catch (e) {
        console.warn('art-doomscroll: changing categories failed', e);
        return 'Could not save. Try again.';
    }
}

function byKindAndName(a: Category, b: Category): number {
    return ORDER[a.kind] - ORDER[b.kind] || a.name.localeCompare(b.name);
}

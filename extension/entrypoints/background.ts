import { apiFetch, getUser, signIn, signOut } from '@/utils/auth';
import { onMessage, statsCacheItem, type Category, type LibraryStats } from '@/utils/messaging';
import { QUEUE_CACHE_KEY, QUEUE_FILTER_KEY } from '@/utils/queue';
import { storage } from 'wxt/utils/storage';
import { isSiteUrl } from '@/utils/site';
import { ApiError } from '@/utils/errors';
import { settingsDirtyItem } from '@/utils/settings';
import { pushSettings, syncSettings } from '@/utils/settings-sync';
import { checkForUpdate } from '@/utils/update-check';

// How long "Open library" waits for a handoff code. A sleeping server (Render's free plan) takes about a minute to
// wake up: rather than a click that does nothing for that long, the site opens without the code and signs in as
// usual (its cookie or Google).
const HANDOFF_TIMEOUT_MS = 8_000;

export default defineBackground(() => {
    onMessage('listWorks', async ({ data }) => {
        const params = new URLSearchParams({ platform: data.platform });
        if (data.status) params.set('status', data.status);
        if (data.sort) params.set('sort', data.sort);
        if (data.pageSize) params.set('pageSize', String(data.pageSize));
        if (data.categoryId) params.set('categoryId', data.categoryId);
        if (data.uncategorized) params.set('uncategorized', 'true');
        const res = await apiFetch(`/works?${params}`);
        return res.json();
    });

    onMessage('saveWork', async ({ data }) => {
        const res = await apiFetch('/works', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...data.work, status: data.status }),
        });
        return res.json();
    });

    onMessage('deleteWork', async ({ data }) => {
        await apiFetch(`/works/${data.workId}`, { method: 'DELETE' });
    });
    
    onMessage('listCategories', async ({ data }) => {
        const res = await apiFetch(`/categories?${new URLSearchParams({ platform: data.platform, status: data.status })}`);
        return res.json();
    });

    onMessage('suggestCategories', async ({ data }) => {
        const res = await apiFetch(`/categories/suggest?${new URLSearchParams({ search: data.search })}`);
        return res.json();
    });

    onMessage('changeCategory', async ({ data }) => {
        const { workId, ...change } = data;
        const res = await apiFetch('/works/categories', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ workIds: [workId], ...change }),
        });
        return ((await res.json()) as { category: Category }).category;
    });

    onMessage('lookupWork', async ({ data }) => {
        const params = new URLSearchParams({
            platform: data.platform,
            externalId: data.externalId,
            artistExternalId: data.artistExternalId,
        });
        const res = await apiFetch(`/works/lookup?${params}`);
        return res.json();
    });

    onMessage('updateWorkStatus', async ({ data }) => {
        const res = await apiFetch(`/works/${data.workId}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: data.status }),
        });
        return res.json();
    });

    onMessage('addArtist', async ({ data }) => {
        const res = await apiFetch('/artists', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ platform: data.platform, ...data.artist, status: data.status }),
        });
        return res.json();
    });

    onMessage('updateArtistStatus', async ({ data }) => {
        const res = await apiFetch(`/artists/${data.artistId}/status`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: data.status }),
        });
        return res.json();
    });

    onMessage('deleteArtist', async ({ data }) => {
        await apiFetch(`/artists/${data.artistId}`, { method: 'DELETE' });
    });

    onMessage('lookupLibrary', async ({ data }) => {
        const res = await apiFetch('/library/lookup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ platform: data.platform, works: data.works, artists: data.artists }),
        });
        return res.json();
    });

    // 400 and 404 are answers here, not failures: the panel says what was wrong with the link.
    onMessage('findWork', async ({ data }) => {
        try {
            const res = await apiFetch(`/works/find?${new URLSearchParams({ url: data.url })}`);
            return { kind: 'found' as const, work: await res.json() };
        } catch (e) {
            if (e instanceof ApiError && e.status === 400) return { kind: 'notLink' as const };
            if (e instanceof ApiError && e.status === 404) return { kind: 'notSaved' as const };
            throw e;
        }
    });

    onMessage('lookAlikes', async ({ data }) => {
        const params = new URLSearchParams({ url: data.url });
        if (data.thumbnailUrl) params.set('thumbnailUrl', data.thumbnailUrl);
        const res = await apiFetch(`/works/look-alikes?${params}`);
        return res.json();
    });

    onMessage('lookAlikeNotSame', async ({ data }) => {
        try {
            await apiFetch('/works/look-alikes/not-same', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ url: data.url, otherId: data.otherId }),
            });
            return true;
        } catch (e) {
            if (e instanceof ApiError && e.status === 404) return false;
            throw e;
        }
    });

    onMessage('mergeWorks', async ({ data }) => {
        const res = await apiFetch('/me/merges/works', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ workIds: data.workIds }),
        });
        return res.json();
    });

    onMessage('splitWork', async ({ data }) => {
        const res = await apiFetch(`/works/${data.workId}/split`, { method: 'POST' });
        return res.json();
    });

    onMessage('undoMerge', async ({ data }) => {
        await apiFetch(`/me/merges/${data.mergeId}`, { method: 'DELETE' });
    });

    onMessage('importLibrary', async ({ data }) => {
        const res = await apiFetch(`/me/import?dryRun=${data.dryRun}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data.file),
        });
        return res.json();
    });

    onMessage('getStats', async () => {
        const before = await getUser();
        const stats = (await (await apiFetch('/me/stats')).json()) as LibraryStats;
        const user = await getUser();
        // Not if the account changed meanwhile.
        if (user && user.email === before?.email) await statsCacheItem.setValue({ email: user.email, stats });
        return stats;
    });

    onMessage('getUser', () => getUser());
    // The options page as it opens: the account's settings first (settings-sync.ts).
    onMessage('syncSettings', () => syncSettings(true).catch(warnSync));
    onMessage('signIn', () => signIn());
    onMessage('signOut', () => signOut());

    // The tab opens next to the page it was asked from (the Pixiv tab for the panel; none for the popup).
    onMessage('openSite', async ({ data, sender }) => {
        if (!isSiteUrl(data.url)) throw new Error(`Not a site URL: ${data.url}`);
        const opener = sender.tab;
        await browser.tabs.create({
            url: await withHandoff(data.url),
            ...(opener ? { index: opener.index + 1, openerTabId: opener.id } : {}),
        });
    });

    // Any sign-out (popup, failed refresh): drop the cached queue and its category, they belong to the previous account. A sign-in:
    // the account's settings.
    storage.watch('local:session', (session, previous) => {
        if (!session) {
            storage.removeItem(QUEUE_CACHE_KEY);
            storage.removeItem(QUEUE_FILTER_KEY);
            void statsCacheItem.removeValue();
        }
        else if (!previous) void syncSettings(true).catch(warnSync);
    });

    // The extension's settings with the account: read now (at most every few minutes), and a change on the options
    // page sent a moment later (several clicks in a row go as one).
    void syncSettings().catch(warnSync);
    // A new version of the extension (utils/update-check.ts): the dot on the icon.
    void checkForUpdate();
    let pushTimer: ReturnType<typeof setTimeout> | undefined;
    settingsDirtyItem.watch((dirty) => {
        if (!dirty) return;
        clearTimeout(pushTimer);
        pushTimer = setTimeout(() => void pushSettings().catch(warnSync), 1_500);
    });
});

// Not saved with the account this time: the settings stay in this browser and go at the next sync.
function warnSync(e: unknown) {
    console.warn('art-doomscroll: settings not synced with the account:', e instanceof Error ? e.message : e);
}

// The extension's session for the site: a one-time code from POST /auth/handoff in the URL fragment
// (#handoff=..., never sent to a server or in a Referer); the site exchanges it for its own session and removes it
// from the address bar. Signed out, API errors or the timeout: the plain URL.
async function withHandoff(url: string): Promise<string> {
    try {
        const res = await apiFetch('/auth/handoff', { method: 'POST', signal: AbortSignal.timeout(HANDOFF_TIMEOUT_MS) });
        const { code } = (await res.json()) as { code: string };
        return `${url.split('#')[0]}#handoff=${code}`;
    } catch {
        return url;
    }
}

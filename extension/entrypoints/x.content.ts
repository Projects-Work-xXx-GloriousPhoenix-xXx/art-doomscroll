import { handleHotkey } from '@/utils/hotkeys';
import { loadSettings } from '@/utils/settings';
import type { WorkPayload } from '@/utils/pixiv/api';
import { createPanel } from '@/components/panel/panel';
import { categoriesFrom } from '@/utils/categories';
import { storage } from 'wxt/utils/storage';
import { isNotSignedIn } from '@/utils/errors';
import { sendMessage, type LookupWorkResult } from '@/utils/messaging';
import { getState, setState } from '@/utils/state';
import { lookupLibrary } from '@/utils/actions';
import { loadQueue, watchQueue } from '@/utils/queue';
import { showMissingWork } from '@/utils/missing';
import { isSignedOut } from '@/utils/session';
import { waitForPost, waitForProfile } from '@/utils/x/api';
import { getProfileHandle, getStatusId } from '@/utils/x/urls';
import { observePosts } from '@/utils/x/cards';
import { handleFacadeClick } from '@/utils/x/facade';
import { hasXImportInProgress, IMPORT_HASH, openXImport } from '@/components/x-import/x-import';

// x.com: the panel on a post page (the post if it has media, else its author) and on a profile, Later buttons on
// posts in feeds, X's Like / Bookmark / Follow buttons save too. Post data comes from x-bridge.content.ts.
export default defineContentScript({
    matches: ['*://x.com/*'],
    cssInjectionMode: 'ui',
    async main(ctx) {
        // The settings (hotkeys, queue order, Undo time) before anything uses them; the panel follows changes.
        const [signedOut] = await Promise.all([isSignedOut(), loadSettings()]);
        setState({ signedOut });

        // In X's messages the corner is the Send button's.
        await createPanel(ctx, 'X', () => /^\/(messages|i\/chat)(\/|$)/.test(location.pathname));
        observePosts(ctx);
        handleChangeLocation(location.href);
        ctx.onInvalidated(watchQueue('X'));
        loadQueue('X');

        ctx.addEventListener(window, 'wxt:locationchange', ({ newUrl }) => {
            handleChangeLocation(newUrl.href);
            loadQueue('X');
        });
        // As on Pixiv: a page restored from the back-forward cache gets its state again.
        ctx.addEventListener(window, 'pagehide', () => {
            if (getState().queue.kind !== 'idle') setState({ queue: { kind: 'loading' } });
        });
        ctx.addEventListener(window, 'pageshow', (e) => {
            if (!e.persisted) return;
            handleChangeLocation(location.href);
            loadQueue('X');
        });
        ctx.addEventListener(window, 'keydown', (e) => handleHotkey(e, 'X', { yieldToPage: true }), { capture: true });

        // "Import from X" (popup, site Settings) opens x.com with #art-doomscroll-import; a reading that moved to the
        // next list's page continues here.
        const checkImportHash = () => {
            if (location.hash !== IMPORT_HASH) return;
            history.replaceState(history.state, '', location.pathname + location.search);
            void openXImport(ctx, { fresh: true });
        };
        if (location.hash !== IMPORT_HASH && hasXImportInProgress()) void openXImport(ctx, { fresh: false });
        checkImportHash();
        ctx.addEventListener(window, 'hashchange', checkImportHash);
        ctx.addEventListener(document, 'click', (e) => handleFacadeClick(e), { capture: true });

        const unwatch = storage.watch('local:session', (session, previous) => {
            if (!!session === !!previous) return;
            if (session) {
                setState({ signedOut: false });
                handleChangeLocation(location.href);
                loadQueue('X');
            } else {
                setState({ signedOut: true, queue: { kind: 'idle' } });
            }
        });
        ctx.onInvalidated(unwatch);
    },
});

// The latest navigation: an older one still waiting for X to render stops writing state.
let navigation: AbortController | null = null;

async function handleChangeLocation(url: string) {
    navigation?.abort();
    const current = new AbortController();
    navigation = current;
    const isStale = () => current.signal.aborted;

    const statusId = getStatusId(url);
    const handle = statusId ? null : getProfileHandle(url);
    if (!statusId && !handle) {
        setState({ work: null, profile: null, save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }
    // Until X has rendered the new page, the panel shows nothing of the previous one.
    setState({ work: null, profile: null, save: { kind: 'idle' }, artist: { kind: 'none' } });

    if (statusId) {
        const post = await waitForPost(statusId, current.signal);
        if (isStale()) return;
        if (!post) {
            await showMissingWork('X', statusId, `https://x.com/i/status/${statusId}`, isStale);
            return;
        }
        if (post.isWork) await showWork(post.work, isStale);
        else await showArtist(post.work.artist, isStale);
        return;
    }

    const artist = await waitForProfile(handle!, current.signal);
    if (isStale() || !artist) return;
    await showArtist(artist, isStale);
}

async function showWork(work: WorkPayload, isStale: () => boolean) {
    if (getState().signedOut) {
        setState({ work, profile: null, save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }
    setState({ work, profile: null, save: { kind: 'checking' }, artist: { kind: 'checking' } });

    let result: LookupWorkResult;
    try {
        result = await sendMessage('lookupWork', {
            platform: work.platform,
            externalId: work.externalId,
            artistExternalId: work.artist.externalId,
        });
    } catch (e) {
        if (isStale()) return;
        setState({ save: { kind: 'idle' }, artist: { kind: 'none' }, ...(isNotSignedIn(e) ? { signedOut: true } : {}) });
        return;
    }

    if (isStale()) return;
    setState({
        signedOut: false,
        save: result.work
            ? { kind: 'saved', workId: result.work.workId, status: result.work.status }
            : { kind: 'idle' },
        categories: categoriesFrom(result.work),
        artist: result.artist
            ? { kind: 'saved', artistId: result.artist.artistId, status: result.artist.status }
            : { kind: 'none' },
    });
}

async function showArtist(artist: WorkPayload['artist'], isStale: () => boolean) {
    const profile = { platform: 'X' as const, artist };
    if (getState().signedOut) {
        setState({ work: null, profile, save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }
    setState({ work: null, profile, save: { kind: 'idle' }, artist: { kind: 'checking' } });

    try {
        const result = await lookupLibrary('X', [], [artist.externalId]);
        if (isStale()) return;
        const found = result.artists[artist.externalId];
        setState({
            signedOut: false,
            artist: found ? { kind: 'saved', artistId: found.artistId, status: found.status } : { kind: 'none' },
        });
    } catch (e) {
        if (isStale()) return;
        setState({ artist: { kind: 'none' }, ...(isNotSignedIn(e) ? { signedOut: true } : {}) });
    }
}

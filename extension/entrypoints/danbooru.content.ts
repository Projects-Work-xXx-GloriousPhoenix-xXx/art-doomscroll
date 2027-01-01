import { handleHotkey } from '@/utils/hotkeys';
import { loadSettings } from '@/utils/settings';
import { fetchArtist, fetchWork, getArtistPage, getPostId, type ArtistPage } from '@/utils/danbooru/api';
import type { WorkPayload } from '@/utils/pixiv/api';
import { observePreviews } from '@/utils/danbooru/cards';
import { handleFacadeClick, handleFacadeKey } from '@/utils/danbooru/facade';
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
import { IMPORT_HASH, openDanbooruImport } from '@/components/danbooru-import/danbooru-import';

// Danbooru (docs/danbooru-dependencies.md): the panel on a post page (/posts/123) and on an artist's page
// (/artists/123, or a search for the artist's tag alone), ⏱ Later on thumbnails, Favorite saving as Liked. Pages load whole (no SPA), but the
// location events are kept as on Pixiv for back / forward.
export default defineContentScript({
    matches: ['*://danbooru.donmai.us/*', '*://safebooru.donmai.us/*'],
    cssInjectionMode: 'ui',
    async main(ctx) {
        // The settings (hotkeys, queue order, Undo time) before anything uses them; the panel follows changes.
        const [signedOut] = await Promise.all([isSignedOut(), loadSettings()]);
        setState({ signedOut });

        await createPanel(ctx, 'Danbooru');
        observePreviews(ctx);
        handleChangeLocation(location.href);
        ctx.onInvalidated(watchQueue('Danbooru'));
        loadQueue('Danbooru');

        // "Import from Danbooru" (popup, site Settings) opens Danbooru with #art-doomscroll-import.
        const checkImportHash = () => {
            if (location.hash !== IMPORT_HASH) return;
            history.replaceState(history.state, '', location.pathname + location.search);
            void openDanbooruImport(ctx);
        };
        checkImportHash();
        ctx.addEventListener(window, 'hashchange', checkImportHash);

        ctx.addEventListener(window, 'wxt:locationchange', ({ newUrl }) => {
            handleChangeLocation(newUrl.href);
            loadQueue('Danbooru');
        });
        // Back / forward from the back-forward cache: as on Pixiv.
        ctx.addEventListener(window, 'pagehide', () => {
            if (getState().queue.kind !== 'idle') setState({ queue: { kind: 'loading' } });
        });
        ctx.addEventListener(window, 'pageshow', (e) => {
            if (!e.persisted) return;
            handleChangeLocation(location.href);
            loadQueue('Danbooru');
        });
        // Danbooru's own keys (A / D for the previous / next post, E to edit, …) stay its own unless ours have
        // something to act on here, as on X.
        ctx.addEventListener(window, 'keydown', (e) => handleHotkey(e, 'Danbooru', { yieldToPage: true }), { capture: true });
        // Danbooru's Favorite (the heart, the sidebar's link, F) also saves the post as Liked.
        ctx.addEventListener(document, 'click', (e) => handleFacadeClick(e), { capture: true });
        ctx.addEventListener(window, 'keydown', (e) => handleFacadeKey(e));

        const unwatch = storage.watch('local:session', (session, previous) => {
            if (!!session === !!previous) return;
            if (session) {
                setState({ signedOut: false });
                handleChangeLocation(location.href);
                loadQueue('Danbooru');
            } else {
                setState({ signedOut: true, queue: { kind: 'idle' } });
            }
        });
        ctx.onInvalidated(unwatch);
    },
});

async function handleChangeLocation(url: string) {
    const artistPage = getArtistPage(url);
    if (artistPage) {
        await handleProfile(artistPage, url);
        return;
    }

    const id = getPostId(url);
    if (!id) {
        setState({ work: null, profile: null, save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }

    let work: WorkPayload;
    try {
        work = await fetchWork(id);
    } catch {
        const isStale = () => getPostId(location.href) !== id;
        if (!isStale()) await showMissingWork('Danbooru', id, url, isStale);
        return;
    }

    if (getPostId(location.href) !== id) return;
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
        if (getPostId(location.href) !== id) return;
        if (isNotSignedIn(e)) {
            setState({ signedOut: true, save: { kind: 'idle' }, artist: { kind: 'none' } });
            return;
        }
        setState({ save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }

    if (getPostId(location.href) !== id) return;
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

// A search for a tag that is not an artist (a character, a series) shows no panel.
async function handleProfile(page: ArtistPage, url: string) {
    const stillHere = () => location.href === url;
    let artist: WorkPayload['artist'] | null;
    try {
        artist = await fetchArtist(page);
    } catch {
        artist = null;
    }
    if (!stillHere()) return;
    if (!artist) {
        setState({ work: null, profile: null, save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }
    const profile = { platform: 'Danbooru' as const, artist };

    if (getState().signedOut) {
        setState({ work: null, profile, save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }
    setState({ work: null, profile, save: { kind: 'idle' }, artist: { kind: 'checking' } });

    try {
        const result = await lookupLibrary('Danbooru', [], [artist.externalId]);
        if (!stillHere()) return;
        const found = result.artists[artist.externalId];
        setState({
            signedOut: false,
            artist: found ? { kind: 'saved', artistId: found.artistId, status: found.status } : { kind: 'none' },
        });
    } catch (e) {
        if (!stillHere()) return;
        setState({ artist: { kind: 'none' }, ...(isNotSignedIn(e) ? { signedOut: true } : {}) });
    }
}

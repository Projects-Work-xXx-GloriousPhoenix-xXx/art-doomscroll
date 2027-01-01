import { handleHotkey } from '@/utils/hotkeys';
import { loadSettings } from '@/utils/settings';
import { fetchArtist, fetchWork, getDeviationId, getProfileUsername } from '@/utils/deviantart/api';
import type { WorkPayload } from '@/utils/pixiv/api';
import { observePreviews } from '@/utils/deviantart/cards';
import { handleFacadeClick } from '@/utils/deviantart/facade';
import { createPanel } from '@/components/panel/panel';
import { categoriesFrom } from '@/utils/categories';
import { storage } from 'wxt/utils/storage';
import { isNotSignedIn } from '@/utils/errors';
import { sendMessage, type LookupWorkResult } from '@/utils/messaging';
import { getState, setState } from '@/utils/state';
import { IMPORT_HASH, openDeviantArtImport } from '@/components/deviantart-import/deviantart-import';
import { IMPORT_FLAG } from '@/utils/import-flag';
import { lookupLibrary } from '@/utils/actions';
import { loadQueue, watchQueue } from '@/utils/queue';
import { showMissingWork } from '@/utils/missing';
import { isSignedOut } from '@/utils/session';

// DeviantArt (docs/deviantart-dependencies.md): the panel on a deviation (/<user>/art/<title>-<id>) and on a
// profile (/<user> and its tabs), ⏱ Later on thumbnails, DeviantArt's Add to Favourites and Watch saving too,
// Import from DeviantArt.
// DeviantArt is a single-page app: the location events follow it from page to page.
export default defineContentScript({
    matches: ['*://www.deviantart.com/*'],
    cssInjectionMode: 'ui',
    async main(ctx) {
        // The settings (hotkeys, queue order, Undo time) before anything uses them; the panel follows changes.
        const [signedOut] = await Promise.all([isSignedOut(), loadSettings()]);
        setState({ signedOut });

        await createPanel(ctx, 'DeviantArt');
        observePreviews(ctx);
        handleChangeLocation(location.href);
        ctx.onInvalidated(watchQueue('DeviantArt'));
        loadQueue('DeviantArt');

        // "Import from DeviantArt" (popup, site Settings) opens DeviantArt with #art-doomscroll-import; the fragment
        // may be gone by now, so the note import-flag.content.ts left at the start counts too.
        const checkImportHash = () => {
            const flagged = sessionStorage.getItem(IMPORT_FLAG) !== null;
            if (location.hash !== IMPORT_HASH && !flagged) return;
            sessionStorage.removeItem(IMPORT_FLAG);
            if (location.hash === IMPORT_HASH) history.replaceState(history.state, '', location.pathname + location.search);
            void openDeviantArtImport(ctx);
        };
        checkImportHash();
        ctx.addEventListener(window, 'hashchange', checkImportHash);

        ctx.addEventListener(window, 'wxt:locationchange', ({ newUrl }) => {
            handleChangeLocation(newUrl.href);
            loadQueue('DeviantArt');
        });
        // Back / forward from the back-forward cache: as on Pixiv.
        ctx.addEventListener(window, 'pagehide', () => {
            if (getState().queue.kind !== 'idle') setState({ queue: { kind: 'loading' } });
        });
        ctx.addEventListener(window, 'pageshow', (e) => {
            if (!e.persisted) return;
            handleChangeLocation(location.href);
            loadQueue('DeviantArt');
        });
        // Ours only when they have something to act on here, as on X: the page's own keys stay its own otherwise.
        ctx.addEventListener(window, 'keydown', (e) => handleHotkey(e, 'DeviantArt', { yieldToPage: true }), { capture: true });
        // DeviantArt's Add to Favourites and Watch also save (the deviation Liked, the artist Watching).
        ctx.addEventListener(document, 'click', (e) => handleFacadeClick(e), { capture: true });

        const unwatch = storage.watch('local:session', (session, previous) => {
            if (!!session === !!previous) return;
            if (session) {
                setState({ signedOut: false });
                handleChangeLocation(location.href);
                loadQueue('DeviantArt');
            } else {
                setState({ signedOut: true, queue: { kind: 'idle' } });
            }
        });
        ctx.onInvalidated(unwatch);
    },
});

async function handleChangeLocation(url: string) {
    const id = getDeviationId(url);
    if (!id) {
        const username = getProfileUsername(url);
        if (username) {
            await handleProfile(username);
            return;
        }
    }
    if (!id) {
        setState({ work: null, profile: null, save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }

    let work: WorkPayload;
    try {
        work = await fetchWork(id, url);
    } catch {
        const isStale = () => getDeviationId(location.href) !== id;
        if (!isStale()) await showMissingWork('DeviantArt', id, url, isStale);
        return;
    }

    if (getDeviationId(location.href) !== id) return;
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
        if (getDeviationId(location.href) !== id) return;
        if (isNotSignedIn(e)) {
            setState({ signedOut: true, save: { kind: 'idle' }, artist: { kind: 'none' } });
            return;
        }
        setState({ save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }

    if (getDeviationId(location.href) !== id) return;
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

// A page of DeviantArt's own that looked like a profile (no such user, a group) shows no panel. A profile's tabs
// keep the same artist.
async function handleProfile(username: string) {
    const stillHere = () => !getDeviationId(location.href) && getProfileUsername(location.href) === username;
    let artist: WorkPayload['artist'] | null;
    try {
        artist = await fetchArtist(username, location.href);
    } catch {
        artist = null;
    }
    if (!stillHere()) return;
    if (!artist) {
        setState({ work: null, profile: null, save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }
    const profile = { platform: 'DeviantArt' as const, artist };

    if (getState().signedOut) {
        setState({ work: null, profile, save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }
    setState({ work: null, profile, save: { kind: 'idle' }, artist: { kind: 'checking' } });

    try {
        const result = await lookupLibrary('DeviantArt', [], [artist.externalId]);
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

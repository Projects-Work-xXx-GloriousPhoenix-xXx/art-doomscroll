import { handleHotkey } from '@/utils/hotkeys';
import { loadSettings } from '@/utils/settings';
import { fetchArtist, fetchWork, getProfileUsername, getProjectId } from '@/utils/artstation/api';
import type { WorkPayload } from '@/utils/pixiv/api';
import { observePreviews } from '@/utils/artstation/cards';
import { handleFacadeClick } from '@/utils/artstation/facade';
import { createPanel } from '@/components/panel/panel';
import { categoriesFrom } from '@/utils/categories';
import { storage } from 'wxt/utils/storage';
import { isNotSignedIn } from '@/utils/errors';
import { sendMessage, type LookupWorkResult } from '@/utils/messaging';
import { getState, setState } from '@/utils/state';
import { IMPORT_HASH, openArtStationImport } from '@/components/artstation-import/artstation-import';
import { IMPORT_FLAG } from '@/utils/import-flag';
import { lookupLibrary } from '@/utils/actions';
import { loadQueue, watchQueue } from '@/utils/queue';
import { showMissingWork } from '@/utils/missing';
import { isSignedOut } from '@/utils/session';

// ArtStation (docs/artstation-dependencies.md): the panel on a project page (/artwork/<id>) and on a profile
// (/<username> and its tabs), ⏱ Later on thumbnails, ArtStation's Like and Follow saving too, Import from
// ArtStation. ArtStation is a
// single-page app: the location events follow it from page to page.
export default defineContentScript({
    matches: ['*://www.artstation.com/*'],
    cssInjectionMode: 'ui',
    async main(ctx) {
        // The settings (hotkeys, queue order, Undo time) before anything uses them; the panel follows changes.
        const [signedOut] = await Promise.all([isSignedOut(), loadSettings()]);
        setState({ signedOut });

        await createPanel(ctx, 'ArtStation');
        observePreviews(ctx);
        handleChangeLocation(location.href);
        ctx.onInvalidated(watchQueue('ArtStation'));
        loadQueue('ArtStation');

        // "Import from ArtStation" (popup, site Settings) opens ArtStation with #art-doomscroll-import; the fragment
        // may be gone by now, so the note import-flag.content.ts left at the start counts too.
        const checkImportHash = () => {
            const flagged = sessionStorage.getItem(IMPORT_FLAG) !== null;
            if (location.hash !== IMPORT_HASH && !flagged) return;
            sessionStorage.removeItem(IMPORT_FLAG);
            if (location.hash === IMPORT_HASH) history.replaceState(history.state, '', location.pathname + location.search);
            void openArtStationImport(ctx);
        };
        checkImportHash();
        ctx.addEventListener(window, 'hashchange', checkImportHash);

        ctx.addEventListener(window, 'wxt:locationchange', ({ newUrl }) => {
            handleChangeLocation(newUrl.href);
            loadQueue('ArtStation');
        });
        // Back / forward from the back-forward cache: as on Pixiv.
        ctx.addEventListener(window, 'pagehide', () => {
            if (getState().queue.kind !== 'idle') setState({ queue: { kind: 'loading' } });
        });
        ctx.addEventListener(window, 'pageshow', (e) => {
            if (!e.persisted) return;
            handleChangeLocation(location.href);
            loadQueue('ArtStation');
        });
        // ArtStation's own keys (L likes a project, the arrows move between an artist's projects) stay its own
        // unless ours have something to act on here, as on X: on a project page our L saves it as Liked instead.
        ctx.addEventListener(window, 'keydown', (e) => handleHotkey(e, 'ArtStation', { yieldToPage: true }), { capture: true });
        // ArtStation's Like and Follow also save (the project Liked, the artist Watching).
        ctx.addEventListener(document, 'click', (e) => handleFacadeClick(e), { capture: true });

        const unwatch = storage.watch('local:session', (session, previous) => {
            if (!!session === !!previous) return;
            if (session) {
                setState({ signedOut: false });
                handleChangeLocation(location.href);
                loadQueue('ArtStation');
            } else {
                setState({ signedOut: true, queue: { kind: 'idle' } });
            }
        });
        ctx.onInvalidated(unwatch);
    },
});

async function handleChangeLocation(url: string) {
    const id = getProjectId(url);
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
        work = await fetchWork(id);
    } catch {
        const isStale = () => getProjectId(location.href) !== id;
        if (!isStale()) await showMissingWork('ArtStation', id, url, isStale);
        return;
    }

    if (getProjectId(location.href) !== id) return;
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
        if (getProjectId(location.href) !== id) return;
        if (isNotSignedIn(e)) {
            setState({ signedOut: true, save: { kind: 'idle' }, artist: { kind: 'none' } });
            return;
        }
        setState({ save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }

    if (getProjectId(location.href) !== id) return;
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

// A page of ArtStation's own that looked like a profile (no such user) shows no panel. A profile's tabs keep the
// same artist.
async function handleProfile(username: string) {
    const stillHere = () => !getProjectId(location.href) && getProfileUsername(location.href) === username;
    let artist: WorkPayload['artist'] | null;
    try {
        artist = await fetchArtist(username);
    } catch {
        artist = null;
    }
    if (!stillHere()) return;
    if (!artist) {
        setState({ work: null, profile: null, save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }
    const profile = { platform: 'ArtStation' as const, artist };

    if (getState().signedOut) {
        setState({ work: null, profile, save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }
    setState({ work: null, profile, save: { kind: 'idle' }, artist: { kind: 'checking' } });

    try {
        const result = await lookupLibrary('ArtStation', [], [artist.externalId]);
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

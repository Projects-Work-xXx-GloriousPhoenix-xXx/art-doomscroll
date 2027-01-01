import { handleHotkey } from "@/utils/hotkeys";
import { loadSettings } from '@/utils/settings';
import { fetchArtist, fetchWork, getArtworkId, getUserId, type WorkPayload } from "@/utils/pixiv/api";
import { handleFacadeClick, syncBookmarks } from "@/utils/pixiv/facade";
import { createPanel } from "@/components/panel/panel";
import { categoriesFrom } from "@/utils/categories";
import { observeRecommendations } from "@/utils/pixiv/cards";
import { storage } from 'wxt/utils/storage';
import { isNotSignedIn } from '@/utils/errors';
import { sendMessage, type LookupWorkResult } from "@/utils/messaging";
import { getState, setState } from "@/utils/state";
import { lookupLibrary } from "@/utils/actions";
import { loadQueue, watchQueue } from "@/utils/queue";
import { showMissingWork, showMissingArtist } from "@/utils/missing";
import { isSignedOut } from "@/utils/session";
import { IMPORT_HASH, openPixivImport } from "@/components/pixiv-import/pixiv-import";

export default defineContentScript({
    matches: ['*://www.pixiv.net/*'],
    cssInjectionMode: 'ui',
    async main(ctx) {
        // The settings (hotkeys, queue order, Undo time) before anything uses them; the panel follows changes.
        const [signedOut] = await Promise.all([isSignedOut(), loadSettings()]);
        setState({ signedOut });

        await createPanel(ctx, 'Pixiv');
        observeRecommendations(ctx);
        handleChangeLocation(location.href);
        ctx.onInvalidated(watchQueue('Pixiv'));
        loadQueue('Pixiv');

        // "Import from Pixiv" (popup, site Settings) opens pixiv.net with #art-doomscroll-import.
        const checkImportHash = () => {
            if (location.hash !== IMPORT_HASH) return;
            history.replaceState(history.state, '', location.pathname + location.search);
            void openPixivImport(ctx);
        };
        checkImportHash();
        ctx.addEventListener(window, 'hashchange', checkImportHash);

        ctx.addEventListener(window, 'wxt:locationchange', ({ newUrl }) => {
            handleChangeLocation(newUrl.href);
            loadQueue('Pixiv');
        });
        // Back / forward may restore the page from the back-forward cache with its old state (queue, statuses).
        // On leaving, drop the queue to "loading" while the page is still live, so a restored page is painted
        // without clickable arrows; pageshow then applies the cache and reloads.
        ctx.addEventListener(window, 'pagehide', () => {
            if (getState().queue.kind !== 'idle') setState({ queue: { kind: 'loading' } });
        });
        ctx.addEventListener(window, 'pageshow', (e) => {
            if (!e.persisted) return;
            handleChangeLocation(location.href);
            loadQueue('Pixiv');
        });
        ctx.addEventListener(window, 'keydown', (e) => handleHotkey(e, 'Pixiv'), { capture: true });
        ctx.addEventListener(document, 'click', (e) => handleFacadeClick(e), { capture: true });

        const unwatch = storage.watch('local:session', (session, previous) => {
            if (!!session === !!previous) return;
            if (session) {
                setState({ signedOut: false });
                handleChangeLocation(location.href);
                loadQueue('Pixiv');
            } else {
                setState({ signedOut: true, queue: { kind: 'idle' } });
            }
        });
        
        ctx.onInvalidated(unwatch);
        ctx.onInvalidated(syncBookmarks());
    },
});

async function handleChangeLocation(url: string) {
    const userId = getUserId(url);
    if (userId) {
        await handleProfile(userId);
        return;
    }

    const id = getArtworkId(url);
    if (!id) {
        setState({ work: null, profile: null, save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }

    let work: WorkPayload;
    try {
        work = await fetchWork(id);
    }
    catch {
        const isStale = () => getArtworkId(location.href) !== id;
        if (!isStale()) await showMissingWork('Pixiv', id, url, isStale);
        return;
    }

    if (getArtworkId(location.href) !== id) return;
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
            artistExternalId: work.artist.externalId
        });
    }
    catch(e) {
        if (getArtworkId(location.href) !== id) return;
        if (isNotSignedIn(e)) {
            setState({ signedOut: true, save: { kind: 'idle' }, artist: { kind: 'none' } });
            return;
        }
        setState({ save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }

    if (getArtworkId(location.href) !== id) return;
    setState({
        signedOut: false,
        save: result.work
            ? { kind: 'saved', workId: result.work.workId, status: result.work.status }
            : { kind: 'idle' },
        categories: categoriesFrom(result.work),
        artist: result.artist
            ? { kind: 'saved', artistId: result.artist.artistId, status: result.artist.status }
            : { kind: 'none' },
    })
}

async function handleProfile(userId: string) {
    let artist: WorkPayload['artist'];
    try {
        artist = await fetchArtist(userId);
    } catch {
        const isStale = () => getUserId(location.href) !== userId;
        if (!isStale()) await showMissingArtist('Pixiv', userId, `https://www.pixiv.net/users/${userId}`, isStale);
        return;
    }

    if (getUserId(location.href) !== userId) return;
    const profile = { platform: 'Pixiv' as const, artist };

    if (getState().signedOut) {
        setState({ work: null, profile, save: { kind: 'idle' }, artist: { kind: 'none' } });
        return;
    }
    setState({ work: null, profile, save: { kind: 'idle' }, artist: { kind: 'checking' } });

    try {
        const result = await lookupLibrary('Pixiv', [], [userId]);
        if (getUserId(location.href) !== userId) return;
        const found = result.artists[userId];
        setState({
            signedOut: false,
            artist: found ? { kind: 'saved', artistId: found.artistId, status: found.status } : { kind: 'none' },
        });
    } catch (e) {
        if (getUserId(location.href) !== userId) return;
        setState({ artist: { kind: 'none' }, ...(isNotSignedIn(e) ? { signedOut: true } : {}) });
    }
}
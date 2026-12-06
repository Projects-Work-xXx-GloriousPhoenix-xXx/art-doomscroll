import { sendMessage, type AddArtistResult, type LookupLibraryResult, type SaveWorkResult } from '@/utils/messaging';
import type { ArtistStatus, Platform, WorkStatus } from '@/utils/types';
import type { WorkPayload } from '@/utils/pixiv/api';
import { isNotSignedIn } from '@/utils/errors';
import { emitLibraryChange, type ChangeSource } from '@/utils/library-events';
import { currentArtist, getState, isBusy, setState } from '@/utils/state';

const LOOKUP_CHUNK = 100;
const QUEUE_PAGE = 100;

export async function setWorkStatus(status: WorkStatus, source: ChangeSource = 'extension') {
    const { work, save, signedOut } = getState();
    if (!work || signedOut || isBusy(save)) return;
    if (save.kind === 'saved' && save.status === status) return;

    const workId = save.kind === 'saved' ? save.workId : null;
    setState({ save: { kind: 'saving', status } });

    try {
        if (workId !== null) {
            const result = await sendMessage('updateWorkStatus', { workId, status });
            emitLibraryChange({ kind: 'work', externalId: work.externalId, status: result.newStatus, source }); 
            if (getState().work?.externalId !== work.externalId) return;
            setState({ save: { kind: 'saved', workId, status: result.newStatus } });
        } else {
            const result = await sendMessage('saveWork', { work, status });
            emitLibraryChange({ kind: 'work', externalId: work.externalId, status: result.status, source }); 
            if (getState().work?.externalId !== work.externalId) return;
            setState({ save: { kind: 'saved', workId: result.workId, status: result.status } });
        }
    } catch (e) {
        if (getState().work?.externalId !== work.externalId) return;
        if (isNotSignedIn(e)) {
            setState({ signedOut: true, save: { kind: 'idle' } });
            return;
        }
        setState({ save: { kind: 'error', message: String(e) } });
    }
}

export async function setArtistStatus(status: ArtistStatus, source: ChangeSource = 'extension') {
    const s = getState();
    const target = currentArtist(s);
    if (!target || s.signedOut || isBusy(s.artist)) return;
    if (s.artist.kind === 'saved' && s.artist.status === status) return;

    const externalId = target.artist.externalId;
    const isStale = () => currentArtist(getState())?.artist.externalId !== externalId;

    const artistId = s.artist.kind === 'saved' ? s.artist.artistId : null;
    setState({ artist: { kind: 'saving', status } });

    try {
        if (artistId !== null) {
            const result = await sendMessage('updateArtistStatus', { artistId, status });
            emitLibraryChange({ kind: 'artist', externalId, status: result.newStatus, source });
            if (isStale()) return;
            setState({ artist: { kind: 'saved', artistId, status: result.newStatus } });
        } else {
            const result = await sendMessage('addArtist', { platform: target.platform, artist: target.artist, status });
            emitLibraryChange({ kind: 'artist', externalId, status: result.status, source });
            if (isStale()) return;
            setState({ artist: { kind: 'saved', artistId: result.artistId, status: result.status } });
        }
    } catch (e) {
        if (isStale()) return;
        if (isNotSignedIn(e)) {
            setState({ signedOut: true, artist: { kind: 'none' } });
            return;
        }
        setState({ artist: { kind: 'error', message: String(e) } });
    }
}

export async function queueWork(work: WorkPayload, status?: WorkStatus, source: ChangeSource = 'extension'): Promise<SaveWorkResult> {
    const result = await sendMessage('saveWork', { work, status });
    emitLibraryChange({ kind: 'work', externalId: work.externalId, status: result.status, source });
    return result;
}

export async function queueArtist(platform: Platform, artist: WorkPayload['artist'], status?: ArtistStatus, source: ChangeSource = 'extension'): Promise<AddArtistResult> {
    const result = await sendMessage('addArtist', { platform, artist, status });
    emitLibraryChange({ kind: 'artist', externalId: artist.externalId, status: result.status, source });
    return result;
}

export async function unqueueWork(externalId: string, workId: string, source: ChangeSource = 'extension'): Promise<void> {
    await sendMessage('deleteWork', { workId });
    emitLibraryChange({ kind: 'work', externalId, status: null, source });
}

export async function unqueueArtist(externalId: string, artistId: string, source: ChangeSource = 'extension'): Promise<void> {
    await sendMessage('deleteArtist', { artistId });
    emitLibraryChange({ kind: 'artist', externalId, status: null, source });
}

export async function removeWork() {
    const { work, save } = getState();
    if (!work || save.kind !== 'saved') return;

    const workId = save.workId;
    setState({ save: { kind: 'removing' } });
    try {
        await unqueueWork(work.externalId, workId);
        if (getState().work?.externalId !== work.externalId) return;
        setState({ save: { kind: 'idle' } });
    } catch (e) {
        if (getState().work?.externalId !== work.externalId) return;
        if (isNotSignedIn(e)) {
            setState({ signedOut: true, save: { kind: 'idle' } });
            return;
        }
        setState({ save: { kind: 'error', message: String(e) } });
    }
}

export async function removeArtist() {
    const s = getState();
    const target = currentArtist(s);
    if (!target || s.artist.kind !== 'saved') return;

    const externalId = target.artist.externalId;
    const isStale = () => currentArtist(getState())?.artist.externalId !== externalId;

    const artistId = s.artist.artistId;
    setState({ artist: { kind: 'removing' } });

    try {
        await unqueueArtist(externalId, artistId);
        if (isStale()) return;
        setState({ artist: { kind: 'none' } });
    } catch (e) {
        if (isStale()) return;
        if (isNotSignedIn(e)) {
            setState({ signedOut: true, artist: { kind: 'none' } });
            return;
        }
        setState({ artist: { kind: 'error', message: String(e) } });
    }
}

export async function toggleWorkStatus(status: WorkStatus) {
    const { save } = getState();
    if (save.kind === 'saved' && save.status === status) {
        await removeWork();
    } else {
        await setWorkStatus(status);
    }
}

export async function toggleArtistStatus(status: ArtistStatus) {
    const { artist } = getState();
    if (artist.kind === 'saved' && artist.status === status) {
        await removeArtist();
    } else {
        await setArtistStatus(status);
    }
}

export async function lookupLibrary(platform: Platform, works: string[], artists: string[]): Promise<LookupLibraryResult> {
    const result: LookupLibraryResult = { works: {}, artists: {} };

    for (let i = 0; i < Math.max(works.length, artists.length); i += LOOKUP_CHUNK) {
        const part = await sendMessage('lookupLibrary', {
            platform,
            works: works.slice(i, i + LOOKUP_CHUNK),
            artists: artists.slice(i, i + LOOKUP_CHUNK),
        });
        Object.assign(result.works, part.works);
        Object.assign(result.artists, part.artists);
    }
    return result;
}

export async function openNextQueued(platform: Platform): Promise<void> {
    const { work, signedOut } = getState();
    if (signedOut) return;

    let items: WorkListItem[];
    try {
        ({ items } = await sendMessage('listWorks', { platform, status: 'Queued', sort: 'Oldest', pageSize: QUEUE_PAGE }));
    } catch (e) {
        setState(isNotSignedIn(e) ? { signedOut: true } : { notice: "Couldn't load the queue" });
        return;
    }
    if (items.length === 0) {
        setState({ notice: 'Queue is empty' });
        return;
    }

    const index = work ? items.findIndex((w) => w.externalId === work.externalId) : -1;
    const next = items[index + 1] ?? items[0]!;
    if (next.externalId === work?.externalId) {
        setState({ notice: 'This is the last work in the queue' });
        return;
    }
    location.assign(next.url);
}
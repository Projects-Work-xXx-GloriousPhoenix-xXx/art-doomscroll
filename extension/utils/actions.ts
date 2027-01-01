import { sendMessage, type AddArtistResult, type LookupLibraryResult, type SaveWorkResult } from '@/utils/messaging';
import type { ArtistStatus, Platform, WorkStatus } from '@/utils/types';
import type { WorkPayload } from '@/utils/pixiv/api';
import { isNotSignedIn } from '@/utils/errors';
import { emitLibraryChange, type ChangeSource } from '@/utils/library-events';
import { currentArtist, getState, isBusy, setState } from '@/utils/state';
import { cancelPendingRemoval, isUndoTarget, offerUndo } from '@/utils/undo';

const LOOKUP_CHUNK = 100;

export const WORK_LABELS: Record<WorkStatus, string> = { Queued: '⏱ Later', Liked: '♥ Like', Disliked: '✕ Dislike' };
export const ARTIST_LABELS: Record<ArtistStatus, string> = { Queued: '⏱ Later', Watching: '★ Follow', Seen: '✓ Seen' };

// Undo is recorded for the panel's own changes (source 'extension'), not for Pixiv's buttons (source 'site').
export async function setWorkStatus(status: WorkStatus, source: ChangeSource = 'extension', recordUndo = source === 'extension') {
    const { work, signedOut } = getState();
    if (!work || signedOut) return;
    // Its removal is still pending: the entry exists, so this is a status change of it.
    const pending = cancelPendingRemoval('work', work.externalId);
    if (pending) await pending.revert();

    const { save } = getState();
    if (isBusy(save)) return;
    if (save.kind === 'saved' && save.status === status) return;
    // A page the site does not show: only an entry that is in the library can change.
    if (getState().missing && save.kind !== 'saved') return;

    const workId = save.kind === 'saved' ? save.workId : null;
    const before = save.kind === 'saved' ? save.status : null;
    setState({ save: { kind: 'saving', status } });

    try {
        let saved: { workId: string; status: WorkStatus; isNew: boolean };
        if (workId !== null) {
            const result = await sendMessage('updateWorkStatus', { workId, status });
            emitLibraryChange({ kind: 'work', externalId: work.externalId, status: result.newStatus, source });
            saved = { workId, status: result.newStatus, isNew: false };
        } else {
            const result = await sendMessage('saveWork', { work, status });
            emitLibraryChange({ kind: 'work', externalId: work.externalId, status: result.status, source });
            saved = result;
        }
        if (getState().work?.externalId !== work.externalId) return;
        setState({ save: { kind: 'saved', workId: saved.workId, status: saved.status } });
        // A save that found the work already in the library (isNew false with no workId known) has no "before".
        if (recordUndo && (before !== null || saved.isNew)) offerWorkUndo(work.externalId, before, saved.status);
    } catch (e) {
        if (getState().work?.externalId !== work.externalId) return;
        if (isNotSignedIn(e)) {
            setState({ signedOut: true, save: { kind: 'idle' } });
            return;
        }
        setState({ save: { kind: 'error', message: String(e) } });
    }
}

function offerWorkUndo(externalId: string, before: WorkStatus | null, after: WorkStatus) {
    offerUndo({
        kind: 'work',
        externalId,
        text: before ? `Work: ${WORK_LABELS[before]} → ${WORK_LABELS[after]}` : `Work saved as ${WORK_LABELS[after]}`,
        async revert() {
            const { work, save } = getState();
            // Changed meanwhile by something else (a card, another tab): leave it.
            if (work?.externalId !== externalId || save.kind !== 'saved' || save.status !== after) return;
            if (before === null) await removeWork(false);
            else await setWorkStatus(before, 'extension', false);
        },
    });
}

export async function setArtistStatus(status: ArtistStatus, source: ChangeSource = 'extension', recordUndo = source === 'extension') {
    const target = currentArtist(getState());
    if (!target || getState().signedOut) return;
    const externalId = target.artist.externalId;
    const pending = cancelPendingRemoval('artist', externalId);
    if (pending) await pending.revert();

    const s = getState();
    if (isBusy(s.artist)) return;
    if (s.artist.kind === 'saved' && s.artist.status === status) return;
    if (s.missing && s.artist.kind !== 'saved') return;

    const isStale = () => currentArtist(getState())?.artist.externalId !== externalId;

    const artistId = s.artist.kind === 'saved' ? s.artist.artistId : null;
    const before = s.artist.kind === 'saved' ? s.artist.status : null;
    setState({ artist: { kind: 'saving', status } });

    try {
        let saved: { artistId: string; status: ArtistStatus; isNew: boolean };
        if (artistId !== null) {
            const result = await sendMessage('updateArtistStatus', { artistId, status });
            emitLibraryChange({ kind: 'artist', externalId, status: result.newStatus, source });
            saved = { artistId, status: result.newStatus, isNew: false };
        } else {
            const result = await sendMessage('addArtist', { platform: target.platform, artist: target.artist, status });
            emitLibraryChange({ kind: 'artist', externalId, status: result.status, source });
            saved = result;
        }
        if (isStale()) return;
        setState({ artist: { kind: 'saved', artistId: saved.artistId, status: saved.status } });
        if (recordUndo && (before !== null || saved.isNew)) offerArtistUndo(externalId, before, saved.status);
    } catch (e) {
        if (isStale()) return;
        if (isNotSignedIn(e)) {
            setState({ signedOut: true, artist: { kind: 'none' } });
            return;
        }
        setState({ artist: { kind: 'error', message: String(e) } });
    }
}

function offerArtistUndo(externalId: string, before: ArtistStatus | null, after: ArtistStatus) {
    offerUndo({
        kind: 'artist',
        externalId,
        text: before ? `Artist: ${ARTIST_LABELS[before]} → ${ARTIST_LABELS[after]}` : `Artist saved as ${ARTIST_LABELS[after]}`,
        async revert() {
            const s = getState();
            if (currentArtist(s)?.artist.externalId !== externalId || s.artist.kind !== 'saved' || s.artist.status !== after) return;
            if (before === null) await removeArtist(false);
            else await setArtistStatus(before, 'extension', false);
        },
    });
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

// undoable: the panel shows the work removed at once and the DELETE waits for the undo to expire (see undo.ts).
// Undoing a new save removes at once.
export async function removeWork(undoable = true) {
    const { work, save } = getState();
    if (!work || save.kind !== 'saved') return;

    const { workId, status } = save;
    const externalId = work.externalId;
    if (undoable) {
        setState({ save: { kind: 'idle' } });
        emitLibraryChange({ kind: 'work', externalId, status: null, source: 'extension' });
        offerUndo({
            kind: 'work',
            externalId,
            text: `Work removed (${WORK_LABELS[status]})`,
            async revert() {
                if (isUndoTarget('work', externalId)) setState({ save: { kind: 'saved', workId, status } });
                emitLibraryChange({ kind: 'work', externalId, status, source: 'extension' });
            },
            async commit() {
                try {
                    await sendMessage('deleteWork', { workId });
                } catch (e) {
                    console.warn('art-doomscroll: removing the work failed', e);
                    if (!isUndoTarget('work', externalId) || getState().save.kind !== 'idle') return;
                    if (isNotSignedIn(e)) setState({ signedOut: true });
                    else setState({ save: { kind: 'error', message: String(e) } });
                }
            },
        });
        return;
    }

    setState({ save: { kind: 'removing' } });
    try {
        await unqueueWork(externalId, workId);
        if (getState().work?.externalId !== externalId) return;
        setState({ save: { kind: 'idle' } });
    } catch (e) {
        if (getState().work?.externalId !== externalId) return;
        if (isNotSignedIn(e)) {
            setState({ signedOut: true, save: { kind: 'idle' } });
            return;
        }
        setState({ save: { kind: 'error', message: String(e) } });
    }
}

export async function removeArtist(undoable = true) {
    const s = getState();
    const target = currentArtist(s);
    if (!target || s.artist.kind !== 'saved') return;

    const externalId = target.artist.externalId;
    const isStale = () => currentArtist(getState())?.artist.externalId !== externalId;
    const { artistId, status } = s.artist;

    if (undoable) {
        setState({ artist: { kind: 'none' } });
        emitLibraryChange({ kind: 'artist', externalId, status: null, source: 'extension' });
        offerUndo({
            kind: 'artist',
            externalId,
            text: `Artist removed (${ARTIST_LABELS[status]})`,
            async revert() {
                if (isUndoTarget('artist', externalId)) setState({ artist: { kind: 'saved', artistId, status } });
                emitLibraryChange({ kind: 'artist', externalId, status, source: 'extension' });
            },
            async commit() {
                try {
                    await sendMessage('deleteArtist', { artistId });
                } catch (e) {
                    console.warn('art-doomscroll: removing the artist failed', e);
                    if (isStale() || getState().artist.kind !== 'none') return;
                    if (isNotSignedIn(e)) setState({ signedOut: true });
                    else setState({ artist: { kind: 'error', message: String(e) } });
                }
            },
        });
        return;
    }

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
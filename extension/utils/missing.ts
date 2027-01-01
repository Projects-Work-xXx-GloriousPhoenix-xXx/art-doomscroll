import { lookupLibrary } from '@/utils/actions';
import { isNotSignedIn } from '@/utils/errors';
import { sendMessage } from '@/utils/messaging';
import { getState, setState } from '@/utils/state';
import type { Platform } from '@/utils/types';

// A page the site does not show (deleted, private, "Page not found"). The panel stays, so the queue can go on, and
// a work or artist that is in my library can still get a status or be removed; what is known of it comes from there.
// One that is not in my library cannot be saved (utils/actions.ts): there is nothing to save.

export async function showMissingWork(platform: Platform, externalId: string, url: string, isStale: () => boolean): Promise<void> {
    const artist = { externalId: '', profileUrl: '' };
    const work = { platform, externalId, url, artist };
    const { signedOut } = getState();
    setState({ work, profile: null, missing: true, save: { kind: signedOut ? 'idle' : 'checking' }, artist: { kind: 'none' } });
    if (signedOut) return;

    try {
        const [library, known] = await Promise.all([
            lookupLibrary(platform, [externalId], []),
            sendMessage('findWork', { url }).catch(() => null),
        ]);
        if (isStale()) return;
        const found = library.works[externalId];
        const saved = found && known?.kind === 'found' ? known.work : null;
        setState({
            work: {
                ...work,
                title: saved?.title ?? undefined,
                thumbnailUrl: saved?.platform === platform ? saved.thumbnailUrl ?? undefined : undefined,
                artist: { ...artist, displayName: saved?.artist?.displayName },
            },
            missing: true,
            signedOut: false,
            save: found ? { kind: 'saved', workId: found.workId, status: found.status } : { kind: 'idle' },
        });
    } catch (e) {
        if (isStale()) return;
        setState(isNotSignedIn(e) ? { signedOut: true, save: { kind: 'idle' } } : { save: { kind: 'error', message: String(e) } });
    }
}

export async function showMissingArtist(platform: Platform, externalId: string, profileUrl: string, isStale: () => boolean): Promise<void> {
    const { signedOut } = getState();
    setState({
        work: null, profile: { platform, artist: { externalId, profileUrl } }, missing: true,
        save: { kind: 'idle' }, artist: { kind: signedOut ? 'none' : 'checking' },
    });
    if (signedOut) return;

    try {
        const found = (await lookupLibrary(platform, [], [externalId])).artists[externalId];
        if (isStale()) return;
        setState({
            signedOut: false,
            artist: found ? { kind: 'saved', artistId: found.artistId, status: found.status } : { kind: 'none' },
        });
    } catch (e) {
        if (isStale()) return;
        setState(isNotSignedIn(e) ? { signedOut: true, artist: { kind: 'none' } } : { artist: { kind: 'error', message: String(e) } });
    }
}

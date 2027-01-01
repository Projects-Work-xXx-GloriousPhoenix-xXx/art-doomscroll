import { showToast, type ToastInput } from '@/components/toast/toast';
import { setArtistStatus, setWorkStatus } from '@/utils/actions';
import type { WorkPayload } from '@/utils/pixiv/api';
import { currentArtist, getState } from '@/utils/state';
import type { ArtistStatus, WorkStatus } from '@/utils/types';

// A saved work's toast: its title (or "Untitled"), "by <artist>", the thumbnail.
export function workToast(work: WorkPayload, status: WorkStatus, changed: boolean): ToastInput {
    const by = work.artist.displayName ?? work.artist.handle;
    return {
        key: `work:${work.externalId}`,
        kind: 'work',
        status,
        changed,
        title: work.title || 'Untitled',
        subtitle: by ? `by ${by}` : undefined,
        imageUrl: work.thumbnailUrl,
    };
}

// A taken back action on the site: the library is not touched, so the toast says it keeps the work or artist.
export function workUndoneToast(work: WorkPayload, heading: string): ToastInput {
    const by = work.artist.displayName ?? work.artist.handle;
    return {
        key: `work:${work.externalId}`,
        kind: 'undone',
        icon: 'undo',
        heading,
        title: work.title || 'Untitled',
        subtitle: by ? `by ${by} · library unchanged` : 'Library unchanged',
        imageUrl: work.thumbnailUrl,
    };
}

export function artistLine(artist: WorkPayload['artist']): string | undefined {
    return artist.handle ? `@${artist.handle}` : undefined;
}

// The site's button on the open work or artist: the panel shows the change, and a toast too, so that every action
// on the site (Liked, Unliked, Now following, Unfollowed, …) has one, wherever it was taken.
// No status: a bookmark, which queues the work only if it is not saved yet. Nothing changed: a toast "· already in
// library" if `always` (X: liking again after an unlike, which kept the library), else none (Pixiv: the panel's own
// Like clicks Pixiv's bookmark, and that click must not toast).
export async function setOpenWorkStatus(status: WorkStatus | undefined, always = false) {
    const s = getState();
    const work = s.work;
    if (!work) return;
    const before = s.save.kind === 'saved' ? s.save.status : null;
    if (status) await setWorkStatus(status, 'site');
    else if (before === null) await setWorkStatus('Queued', 'site');
    const after = getState().save;
    if (getState().work?.externalId !== work.externalId) return;
    if (after.kind === 'saved' && (always || after.status !== before)) {
        showToast(workToast(work, after.status, after.status !== before));
    }
    else if (after.kind === 'error') showToast({ kind: 'error', title: 'Not saved', subtitle: after.message });
}

export async function setOpenArtistStatus(status: ArtistStatus, always = false) {
    const target = currentArtist(getState());
    if (!target) return;
    const s = getState();
    const before = s.artist.kind === 'saved' ? s.artist.status : null;
    await setArtistStatus(status, 'site');
    if (currentArtist(getState())?.artist.externalId !== target.artist.externalId) return;
    const after = getState().artist;
    const { artist } = target;
    if (after.kind === 'saved' && (always || after.status !== before)) {
        showToast({
            key: `artist:${artist.externalId}`, kind: 'artist', status: after.status, changed: after.status !== before,
            title: artist.displayName ?? artist.handle, subtitle: artistLine(artist), imageUrl: artist.avatarUrl,
        });
    } else if (after.kind === 'error') {
        showToast({ kind: 'error', title: 'Artist not saved', subtitle: after.message });
    }
}

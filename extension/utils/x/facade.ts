// X's own buttons also save (docs/x-dependencies.md, "Facade"): Like → the work Liked; Bookmark → the work Later
// unless it is already in the library; Follow → the artist Watching. Unlike moves a Liked work back to Later (any
// other status stays). Removing a bookmark and unfollowing change nothing here, but a toast says the library is
// unchanged.
// No undo is recorded (it would not undo X's like or bookmark).
// Every action is confirmed with a toast, on the open work or artist too.
import { lookupLibrary, queueArtist, queueWork } from '@/utils/actions';
import type { WorkPayload } from '@/utils/pixiv/api';
import { getSettings } from '@/utils/settings';
import { currentArtist, getState } from '@/utils/state';
import { postOf } from '@/utils/x/api';
import { showToast } from '@/components/toast/toast';
import { artistLine, setOpenArtistStatus, setOpenWorkStatus, workToast, workUndoneToast } from '@/utils/toasts';

const LIKE_SELECTOR = '[data-testid="like"]';
const BOOKMARK_SELECTOR = '[data-testid="bookmark"]';
// "<userId>-follow"; "-unfollow" does not match.
const FOLLOW_SELECTOR = '[data-testid$="-follow"]';
// Where a follow button that is not the open artist's sits: a user row (Who to follow, lists) or a hover card.
const USER_BOX_SELECTOR = '[data-testid="UserCell"], [data-testid="HoverCard"]';
const HANDLE_HREF = /^\/([A-Za-z0-9_]{1,15})$/;
// Taking back: unlike, remove bookmark; unfollow asks first, and only its confirmation counts.
const UNLIKE_SELECTOR = '[data-testid="unlike"]';
const UNBOOKMARK_SELECTOR = '[data-testid="removeBookmark"]';
const UNFOLLOW_SELECTOR = '[data-testid$="-unfollow"]';
const CONFIRM_SELECTOR = '[data-testid="confirmationSheetConfirm"]';
const CONFIRM_WAIT_MS = 30_000;

// The unfollow waiting for X's confirmation.
let pendingUnfollow: { artist: WorkPayload['artist'] | null; at: number } | null = null;

export function handleFacadeClick(e: MouseEvent) {
    if (!(e.target instanceof Element)) return;
    if (getState().signedOut) return;
    const { siteLikes, siteFollows } = getSettings();
    if (siteLikes) onPostButton(e.target);
    if (siteFollows) onFollowButton(e.target);
}

function onPostButton(target: Element) {
    const like = target.closest(LIKE_SELECTOR);
    if (like) {
        const post = postOf(like);
        if (post?.isWork) trackWork(post.work, 'like');
        return;
    }

    const bookmark = target.closest(BOOKMARK_SELECTOR);
    if (bookmark) {
        const post = postOf(bookmark);
        if (post?.isWork) trackWork(post.work, 'bookmark');
        return;
    }

    const unlike = target.closest(UNLIKE_SELECTOR);
    if (unlike) {
        const post = postOf(unlike);
        if (post?.isWork) trackUnlike(post.work);
        return;
    }

    const unbookmark = target.closest(UNBOOKMARK_SELECTOR);
    if (unbookmark) {
        const post = postOf(unbookmark);
        if (post?.isWork) showToast(workUndoneToast(post.work, 'Bookmark removed on X'));
        return;
    }
}

function onFollowButton(target: Element) {
    const follow = target.closest(FOLLOW_SELECTOR);
    if (follow) {
        const userId = follow.getAttribute('data-testid')!.replace(/-follow$/, '');
        if (/^\d+$/.test(userId)) trackFollow(userId, follow);
        return;
    }

    const unfollow = target.closest(UNFOLLOW_SELECTOR);
    if (unfollow) {
        const userId = unfollow.getAttribute('data-testid')!.replace(/-unfollow$/, '');
        if (!/^\d+$/.test(userId)) return;
        const open = currentArtist(getState())?.artist;
        const artist = open?.externalId === userId ? open : artistFromBox(userId, unfollow.closest(USER_BOX_SELECTOR));
        pendingUnfollow = { artist, at: Date.now() };
        return;
    }

    if (pendingUnfollow && target.closest(CONFIRM_SELECTOR)) {
        const { artist, at } = pendingUnfollow;
        pendingUnfollow = null;
        if (Date.now() - at > CONFIRM_WAIT_MS) return;
        showToast({
            key: artist ? `artist:${artist.externalId}` : undefined,
            kind: 'undone', icon: 'undo', heading: 'Unfollowed on X', avatar: true,
            title: artist ? artist.displayName ?? artist.handle : undefined,
            subtitle: artist ? `${artistLine(artist) ?? ''} · library unchanged`.replace(/^ · /, '') : 'Library unchanged',
            imageUrl: artist?.avatarUrl,
        });
    }
}

function trackWork(work: WorkPayload, button: 'like' | 'bookmark') {
    const s = getState();
    if (work.externalId === s.work?.externalId) {
        setOpenWorkStatus(button === 'like' ? 'Liked' : undefined, true);
        return;
    }
    // A bookmark sends no status: the API queues a new work and keeps the status of a saved one.
    const status = button === 'like' ? 'Liked' : undefined;
    queueWork(work, status, 'site')
        .then((result) => showToast(workToast(work, result.status, status !== undefined || result.isNew)))
        .catch((err) => {
            console.warn('[art-doomscroll] facade: failed to save work', err);
            showToast({ kind: 'error', title: 'Not saved', subtitle: String(err) });
        });
}

// Unlike: a Liked work goes back to Later; otherwise (Queued, Disliked, not saved) the library is unchanged.
function trackUnlike(work: WorkPayload) {
    const s = getState();
    if (work.externalId === s.work?.externalId) {
        if (s.save.kind === 'saved' && s.save.status === 'Liked') setOpenWorkStatus('Queued', true);
        else showToast(workUndoneToast(work, 'Unliked on X'));
        return;
    }
    lookupLibrary('X', [work.externalId], [])
        .then(async ({ works }) => {
            if (works[work.externalId]?.status !== 'Liked') {
                showToast(workUndoneToast(work, 'Unliked on X'));
                return;
            }
            const result = await queueWork(work, 'Queued', 'site');
            showToast(workToast(work, result.status, true));
        })
        .catch((err) => {
            console.warn('[art-doomscroll] facade: failed to unlike work', err);
            showToast({ kind: 'error', title: 'Not changed', subtitle: String(err) });
        });
}

function trackFollow(userId: string, button: Element) {
    if (userId === currentArtist(getState())?.artist.externalId) {
        setOpenArtistStatus('Watching', true);
        return;
    }
    const artist = artistFromBox(userId, button.closest(USER_BOX_SELECTOR));
    if (!artist) return;
    queueArtist('X', artist, 'Watching', 'site')
        .then((result) => showToast({
            key: `artist:${artist.externalId}`, kind: 'artist', status: result.status, changed: true,
            title: artist.displayName ?? artist.handle, subtitle: artistLine(artist), imageUrl: artist.avatarUrl,
        }))
        .catch((err) => {
            console.warn('[art-doomscroll] facade: failed to save artist', err);
            showToast({ kind: 'error', title: 'Artist not saved', subtitle: String(err) });
        });
}

// A user row or hover card: the handle from its profile link, the name and the avatar next to it.
export function artistFromBox(userId: string, box: Element | null): WorkPayload['artist'] | null {
    if (!box) return null;
    const link = [...box.querySelectorAll<HTMLAnchorElement>('a[href]')]
        .find((a) => HANDLE_HREF.test(a.getAttribute('href') ?? ''));
    const handle = link?.getAttribute('href')?.match(HANDLE_HREF)?.[1];
    if (!handle) return null;
    const name = box.querySelector('[data-testid="User-Name"] span, a[href] span')?.textContent?.trim();
    const avatar = box.querySelector<HTMLImageElement>('img[src*="/profile_images/"]')?.src;
    return {
        externalId: userId,
        profileUrl: `https://x.com/i/user/${userId}`,
        handle,
        displayName: name || handle,
        avatarUrl: avatar?.replace(/_(normal|bigger|x96|200x200)(\.\w+)$/, '_400x400$2'),
    };
}

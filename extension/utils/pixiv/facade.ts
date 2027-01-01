import { queueArtist, queueWork } from '@/utils/actions';
import { fetchArtist, fetchWork, getArtworkId } from '@/utils/pixiv/api';
import type { ArtistStatus, WorkStatus } from '@/utils/types';
import { getSettings } from '@/utils/settings';
import { currentArtist, getState } from '@/utils/state';
import { onLibraryChange } from '@/utils/library-events';
import { showToast } from '@/components/toast/toast';
import { artistLine, setOpenArtistStatus, setOpenWorkStatus, workToast } from '@/utils/toasts';

// Pixiv DOM: analytics attributes, more stable than generated classes. May break on Pixiv redesigns.
const BOOKMARK_SELECTOR = 'button.gtm-main-bookmark';
const CARD_BOOKMARK_SELECTOR = '[data-ga4-label="bookmark_button"] button';
const FOLLOW_SELECTOR = 'button[data-click-label="follow"]';
const BOOKMARKED_COLOR = 'rgb(255, 64, 96)';

export function handleFacadeClick(e: MouseEvent) {
    if (!(e.target instanceof Element)) return;
    if (getState().signedOut) return;

    const { siteLikes, siteFollows } = getSettings();

    if (siteLikes && e.target.closest(BOOKMARK_SELECTOR)) {
        setOpenWorkStatus('Liked');
        return;
    }

    const cardBookmark = siteLikes && e.target.closest(CARD_BOOKMARK_SELECTOR);
    if (cardBookmark) {
        const id = findCardWorkId(cardBookmark);
        if (id) trackWork(id, isBookmarked(cardBookmark) ? 'Disliked' : 'Liked');
        return;
    }

    const follow = siteFollows && e.target.closest<HTMLButtonElement>(FOLLOW_SELECTOR);
    if (follow) {
        const userId = follow.dataset.gtmUserId;
        if (!userId) return;
        trackArtist(userId, follow.dataset.variant === 'Primary' ? 'Watching' : 'Seen');
    }
}

function trackWork(id: string, status: WorkStatus) {
    if (id === getState().work?.externalId) {
        setOpenWorkStatus(status);
        return;
    }
    // Not the open work (a carousel): the panel does not show it.
    fetchWork(id)
        .then(async (work) => {
            const result = await queueWork(work, status, 'site');
            showToast(workToast(work, result.status, true));
        })
        .catch((err) => {
            console.warn('[art-doomscroll] facade: failed to save work', err);
            showToast({ kind: 'error', title: 'Not saved', subtitle: String(err) });
        });
}

function trackArtist(userId: string, status: ArtistStatus) {
    if (userId === currentArtist(getState())?.artist.externalId) {
        setOpenArtistStatus(status);
        return;
    }
    fetchArtist(userId)
        .then(async (artist) => {
            const result = await queueArtist('Pixiv', artist, status, 'site');
            showToast({
                key: `artist:${artist.externalId}`, kind: 'artist', status: result.status, changed: true,
                title: artist.displayName ?? artist.handle, subtitle: artistLine(artist), imageUrl: artist.avatarUrl,
            });
        })
        .catch((err) => {
            console.warn('[art-doomscroll] facade: failed to save artist', err);
            showToast({ kind: 'error', title: 'Artist not saved', subtitle: String(err) });
        });
}

function findCardWorkId(el: Element): string | null {
    let node = el.parentElement;
    for (let depth = 0; node && depth < 4; depth++, node = node.parentElement) {
        const link = node.querySelector<HTMLAnchorElement>('a[href*="/artworks/"]');
        if (link) return getArtworkId(link.href);
    }
    return null;
}

function isBookmarked(button: Element): boolean {
    const svg = button.querySelector('svg');
    return !!svg && getComputedStyle(svg).color === BOOKMARKED_COLOR;
}

export function syncBookmarks(): () => void {
    return onLibraryChange((change) => {
        if (change.kind !== 'work' || change.status !== 'Liked' || change.source !== 'extension') return;
        if (!getSettings().pixivBookmark || change.externalId !== getArtworkId(location.href)) return;
        document.querySelector<HTMLButtonElement>(BOOKMARK_SELECTOR)?.click();
    });
}
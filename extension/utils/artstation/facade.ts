import { getSettings } from '@/utils/settings';
import { currentArtist, getState } from '@/utils/state';
import { setOpenArtistStatus, setOpenWorkStatus } from '@/utils/toasts';

// ArtStation's own buttons also save (docs/artstation-dependencies.md, Facade), as Pixiv's and X's do: Like on a
// project page → the project Liked; Follow on a project page (by the author) or on a profile → the artist
// Watching. Unliking and unfollowing change nothing in the library. The extension never presses ArtStation's
// buttons itself.

// Not liked yet: "Like this artwork (L)"; a liked project's button says something else.
const LIKE_SELECTOR = 'project-like-button button[title^="Like this"]';
// The open artist's Follow: beside the project's author, or in a profile's header.
const FOLLOW_SELECTOR = '.project-author follow-button button, .user-buttons follow-button button';

export function handleFacadeClick(e: MouseEvent) {
    if (!(e.target instanceof Element) || getState().signedOut) return;

    if (e.target.closest(LIKE_SELECTOR)) {
        if (getSettings().siteLikes && getState().work) void setOpenWorkStatus('Liked');
        return;
    }

    if (!getSettings().siteFollows) return;
    const follow = e.target.closest<HTMLElement>(FOLLOW_SELECTOR);
    // "Follow this user" only: the same button unfollows once followed.
    if (follow && follow.title.startsWith('Follow') && currentArtist(getState())) {
        void setOpenArtistStatus('Watching', true);
    }
}

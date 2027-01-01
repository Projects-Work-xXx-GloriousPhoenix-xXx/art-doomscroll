import { getSettings } from '@/utils/settings';
import { currentArtist, getState } from '@/utils/state';
import { setOpenArtistStatus, setOpenWorkStatus } from '@/utils/toasts';

// DeviantArt's own buttons also save (docs/deviantart-dependencies.md, Facade), as Pixiv's and ArtStation's do:
// Add to Favourites on a deviation → the deviation Liked; Watch beside its author ("By <name>") or in a profile's
// navigation → the artist Watching. Taking them back changes nothing in the library. The extension never presses
// DeviantArt's buttons itself. Its class names are generated, so the buttons are found by their label and place.

// Not favourited yet: "Add to Favourites"; a favourited deviation's button says something else.
const FAVOURITE_SELECTOR = 'button[aria-label="Add to Favourites"]';

export function handleFacadeClick(e: MouseEvent) {
    if (!(e.target instanceof Element) || getState().signedOut) return;

    if (e.target.closest(FAVOURITE_SELECTOR)) {
        if (getSettings().siteLikes && getState().work) void setOpenWorkStatus('Liked');
        return;
    }

    if (!getSettings().siteFollows) return;
    const button = e.target.closest('button');
    // "Watch" only: the same button unwatches once watched.
    if (!button || button.textContent?.trim() !== 'Watch' || !currentArtist(getState())) return;
    const s = getState();
    const isAuthors = s.work
        ? /^By\s/.test(button.parentElement?.textContent?.trim() ?? '')
        : !!s.profile && !!button.closest('nav');
    if (isAuthors) void setOpenArtistStatus('Watching', true);
}

import { getSettings } from '@/utils/settings';
import { getState } from '@/utils/state';
import { setOpenWorkStatus } from '@/utils/toasts';

// Danbooru's own Favorite on a post page saves the post as Liked, as Pixiv's bookmark and X's Like do
// (docs/danbooru-dependencies.md, Facade): the heart under the picture (form#add-fav-button), "Favorite" in the
// sidebar's options (a#add-to-favorites) and its key, F. Unfavoriting changes nothing in the library. The extension
// never presses Danbooru's buttons itself.

const ADD_FAVORITE_SELECTOR = '#add-fav-button, #add-to-favorites';

export function handleFacadeClick(e: MouseEvent) {
    if (!(e.target instanceof Element) || getState().signedOut || !getSettings().siteLikes) return;
    const add = e.target.closest(ADD_FAVORITE_SELECTOR);
    if (add && isOpenPost(add)) void setOpenWorkStatus('Liked');
}

// F (no modifiers, not typing): Danbooru's shortcut for Favorite, while the post is not a favorite yet.
export function handleFacadeKey(e: KeyboardEvent) {
    if (e.code !== 'KeyF' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    if (getState().signedOut || !getSettings().siteLikes || isTyping(e)) return;
    const add = document.querySelector<HTMLElement>('#add-to-favorites');
    if (add && add.style.display !== 'none' && isOpenPost(add)) void setOpenWorkStatus('Liked');
}

// The button's post (in its URL) is the one in the panel.
function isOpenPost(el: Element): boolean {
    const url = el.getAttribute('action') ?? el.getAttribute('href') ?? '';
    const id = url.match(/post_id=(\d+)/)?.[1];
    return !!id && id === getState().work?.externalId;
}

function isTyping(e: KeyboardEvent): boolean {
    const target = e.composedPath()[0] ?? e.target;
    if (!(target instanceof HTMLElement)) return false;
    return target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
}

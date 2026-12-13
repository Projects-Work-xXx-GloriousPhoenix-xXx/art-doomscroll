// "⏱ Later" on posts with media in X's feeds (home, profiles, search, replies), in the top left corner of the
// media, and on the cells of a profile's Media grid (Photos, Videos), as on Pixiv's thumbnails (utils/pixiv/cards.ts). The post open in the panel has none (the panel is its
// buttons).
import { createQuickButton, type QuickButton } from '@/components/quick-button/quick-button';
import { lookupLibrary, queueWork, unqueueWork } from '@/utils/actions';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { onLibraryChange, type LibraryChange } from '@/utils/library-events';
import { getState, subscribe } from '@/utils/state';
import { ARTICLE_SELECTOR, readPost } from '@/utils/x/api';
import { GRID_CELL_SELECTOR, POST_ATTR } from '@/utils/x/post';

// A photo or a video's player (both wrapped in tweetPhoto); several photos are a horizontal carousel.
const MEDIA_SELECTOR = '[data-testid="tweetPhoto"]';
const CAROUSEL_SELECTOR = '[data-testid="ScrollSnap-SwipeableList"]';
// A quoted post is a box inside the post: its media are not the post's.
const QUOTE_SELECTOR = 'div[role="link"]';
const DONE_ATTR = 'data-ad-done';
const QUICK_ATTR = 'data-ad-quick';

const registry = new Map<string, Set<QuickButton>>();

export function observePosts(ctx: ContentScriptContext) {
    scan();

    let scheduled = false;
    const observer = new MutationObserver(() => {
        if (scheduled) return;
        scheduled = true;
        requestAnimationFrame(() => {
            scheduled = false;
            scan();
        });
    });
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: [POST_ATTR] });
    ctx.onInvalidated(() => observer.disconnect());

    let wasSignedOut = getState().signedOut;
    let pageWork = getState().work?.externalId;
    const unsubscribe = subscribe((s) => {
        const work = s.work?.externalId;
        if (work !== pageWork) {
            pageWork = work;
            if (work) unbindWork(work);
        }
        if (s.signedOut === wasSignedOut) return;
        wasSignedOut = s.signedOut;
        if (s.signedOut) removeAllButtons();
        else scan();
    });
    ctx.onInvalidated(() => { unsubscribe(); });
    ctx.onInvalidated(onLibraryChange(applyChange));
}

function scan() {
    if (getState().signedOut) return;
    const pending = new Map<string, QuickButton[]>();
    const currentWork = getState().work?.externalId;

    document.querySelectorAll(`${ARTICLE_SELECTOR}, ${GRID_CELL_SELECTOR}`).forEach((article) => {
        const post = readPost(article);
        const box = article.matches(GRID_CELL_SELECTOR) ? cellBox(article) : mediaBox(article);
        const id = post?.isWork ? post.work.externalId : null;
        if (!box) return;

        const bound = box.getAttribute(DONE_ATTR);
        if (bound === id) return;
        if (bound !== null) unbind(box);
        if (!id || !post || id === currentWork) return;

        box.setAttribute(DONE_ATTR, id);
        if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
        const work = post.work;
        const button = createQuickButton('⏱ Later', async () => {
            const result = await queueWork(work);
            return {
                status: result.status,
                undo: result.isNew ? () => unqueueWork(id, result.workId) : undefined,
            };
        });
        button.element.setAttribute(QUICK_ATTR, '');
        button.element.style.cssText = 'position: absolute; top: 6px; left: 6px; z-index: 2;';
        box.append(button.element);

        const list = pending.get(id) ?? [];
        list.push(button);
        pending.set(id, list);
        const set = registry.get(id) ?? new Set();
        set.add(button);
        registry.set(id, set);
    });

    void markSaved(pending);
}

async function markSaved(pending: Map<string, QuickButton[]>) {
    if (pending.size === 0) return;
    try {
        const result = await lookupLibrary('X', [...pending.keys()], []);
        for (const [id, info] of Object.entries(result.works)) {
            pending.get(id)?.forEach((b) => b.markSaved(info.status));
        }
    } catch (err) {
        console.warn('[art-doomscroll] x cards: lookup failed', err);
    }
}

function applyChange(change: LibraryChange) {
    if (change.kind !== 'work') return;
    const set = registry.get(change.externalId);
    if (!set) return;
    for (const button of set) {
        if (button.element.isConnected) button.setStatus(change.status);
        else set.delete(button);
    }
    if (set.size === 0) registry.delete(change.externalId);
}

// The element the button sits in, with the media's top left corner: the carousel (it does not scroll with the
// photos), a photo's link box, or a video's wrapper.
function mediaBox(article: Element): HTMLElement | null {
    const media = [...article.querySelectorAll<HTMLElement>(MEDIA_SELECTOR)]
        .find((m) => !isInQuote(m, article));
    if (!media) return null;
    const carousel = media.closest<HTMLElement>(CAROUSEL_SELECTOR);
    if (carousel && article.contains(carousel)) return carousel;
    const link = media.closest('a');
    if (link && article.contains(link) && link.parentElement) return link.parentElement;
    return media;
}

// A grid cell: the box around its link (the button beside the link, not in it: a click must not open the post).
function cellBox(cell: Element): HTMLElement | null {
    return cell.querySelector('a[href*="/status/"]')?.parentElement ?? null;
}

function isInQuote(el: Element, article: Element): boolean {
    const quote = el.closest(QUOTE_SELECTOR);
    return !!quote && article.contains(quote);
}

function unbind(box: Element) {
    box.querySelector(`:scope > [${QUICK_ATTR}]`)?.remove();
    box.removeAttribute(DONE_ATTR);
}

// The work just opened in the panel: its feed buttons go (on a post page, the post's own bar).
function unbindWork(id: string) {
    registry.get(id)?.forEach((button) => {
        const box = button.element.parentElement;
        button.element.remove();
        box?.removeAttribute(DONE_ATTR);
    });
    registry.delete(id);
    // A newly opened post page: its media may have been bound before the panel knew the work.
    document.querySelectorAll(`[${DONE_ATTR}="${CSS.escape(id)}"]`).forEach(unbind);
}

function removeAllButtons() {
    document.querySelectorAll(`[${QUICK_ATTR}]`).forEach((el) => el.remove());
    document.querySelectorAll(`[${DONE_ATTR}]`).forEach((el) => el.removeAttribute(DONE_ATTR));
    registry.clear();
}


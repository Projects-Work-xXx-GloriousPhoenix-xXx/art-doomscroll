// "⏱ Later" on DeviantArt's deviation thumbnails (the home feed, tags and searches, a profile's gallery and
// favourites, "More from" under a deviation), in the top left corner as on Pixiv (utils/pixiv/cards.ts). A thumbnail
// is a link to the deviation around a div[data-testid="thumb"]; the button goes in the link's parent, beside the
// link, so that its clicks are not the link's. The deviation open in the panel has none. The deviation itself is
// read on the click.
import { createQuickButton, type QuickButton } from '@/components/quick-button/quick-button';
import { lookupLibrary, queueWork, unqueueWork } from '@/utils/actions';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { onLibraryChange, type LibraryChange } from '@/utils/library-events';
import { getState, subscribe } from '@/utils/state';
import { fetchWork, getDeviationId } from '@/utils/deviantart/api';

// DeviantArt's class names are generated: the thumbnail is found by its link and its test id.
const LINK_SELECTOR = 'a[href*="/art/"]:has(> [data-testid="thumb"])';
const DONE_ATTR = 'data-ad-done';
const QUICK_ATTR = 'data-ad-quick';

const registry = new Map<string, Set<QuickButton>>();

export function observePreviews(ctx: ContentScriptContext) {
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
    observer.observe(document.body, { childList: true, subtree: true });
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

    document.querySelectorAll<HTMLAnchorElement>(LINK_SELECTOR).forEach((link) => {
        const box = link.parentElement;
        const id = box ? getDeviationId(link.href) : null;
        if (!box || !id) return;
        // DeviantArt may reuse an item for another deviation: its old button goes.
        const done = box.getAttribute(DONE_ATTR);
        if (done === id) return;
        if (done !== null) unbind(box);
        if (id === currentWork) return;

        box.setAttribute(DONE_ATTR, id);
        if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
        const button = createQuickButton('⏱ Later', async () => {
            const result = await queueWork(await fetchWork(id, link.href));
            return {
                status: result.status,
                undo: result.isNew ? () => unqueueWork(id, result.workId) : undefined,
            };
        });
        button.element.setAttribute(QUICK_ATTR, '');
        // The pointer / mouse events stay with the button too (its own click handler stops the click), so that no
        // handler on the card acts on them.
        for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'auxclick']) {
            button.element.addEventListener(type, (e) => e.stopPropagation());
        }
        // Above the thumbnail's hover overlay (title, author, favourite), which takes the click otherwise.
        button.element.style.cssText = 'position: absolute; top: 6px; left: 6px; z-index: 10;';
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
        const result = await lookupLibrary('DeviantArt', [...pending.keys()], []);
        for (const [id, info] of Object.entries(result.works)) {
            pending.get(id)?.forEach((b) => b.markSaved(info.status));
        }
    } catch (err) {
        console.warn('[art-doomscroll] deviantart cards: lookup failed', err);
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

function unbind(box: Element) {
    box.querySelector(`:scope > [${QUICK_ATTR}]`)?.remove();
    box.removeAttribute(DONE_ATTR);
}

function unbindWork(id: string) {
    registry.get(id)?.forEach((button) => {
        const box = button.element.parentElement;
        button.element.remove();
        box?.removeAttribute(DONE_ATTR);
    });
    registry.delete(id);
    document.querySelectorAll(`[${DONE_ATTR}="${CSS.escape(id)}"]`).forEach(unbind);
}

function removeAllButtons() {
    document.querySelectorAll(`[${QUICK_ATTR}]`).forEach((el) => el.remove());
    document.querySelectorAll(`[${DONE_ATTR}]`).forEach((el) => el.removeAttribute(DONE_ATTR));
    registry.clear();
}

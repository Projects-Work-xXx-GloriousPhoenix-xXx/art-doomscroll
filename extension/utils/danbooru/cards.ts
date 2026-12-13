// "⏱ Later" on Danbooru's post thumbnails (searches, an artist's posts, pools, related posts), in the bottom left
// corner, as on Pixiv's and X's (utils/pixiv/cards.ts, utils/x/cards.ts). The post open in the panel has none.
// A thumbnail carries only the post id: the post itself is fetched on the click.
import { createQuickButton, type QuickButton } from '@/components/quick-button/quick-button';
import { lookupLibrary, queueWork, unqueueWork } from '@/utils/actions';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { onLibraryChange, type LibraryChange } from '@/utils/library-events';
import { getState, subscribe } from '@/utils/state';
import { fetchWork } from '@/utils/danbooru/api';

const PREVIEW_SELECTOR = 'article.post-preview[data-id]';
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

    document.querySelectorAll<HTMLElement>(PREVIEW_SELECTOR).forEach((article) => {
        const id = article.dataset.id;
        const box = previewBox(article);
        if (!id || !box || box.hasAttribute(DONE_ATTR) || id === currentWork) return;

        box.setAttribute(DONE_ATTR, id);
        if (getComputedStyle(box).position === 'static') box.style.position = 'relative';
        const button = createQuickButton('⏱ Later', async () => {
            const result = await queueWork(await fetchWork(id));
            return {
                status: result.status,
                undo: result.isNew ? () => unqueueWork(id, result.workId) : undefined,
            };
        });
        button.element.setAttribute(QUICK_ATTR, '');
        // Bottom left: Danbooru's thumbnails sit at the bottom of their square box, so the top is often empty space.
        button.element.style.cssText = 'position: absolute; bottom: 4px; left: 4px; z-index: 2;';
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
        const result = await lookupLibrary('Danbooru', [...pending.keys()], []);
        for (const [id, info] of Object.entries(result.works)) {
            pending.get(id)?.forEach((b) => b.markSaved(info.status));
        }
    } catch (err) {
        console.warn('[art-doomscroll] danbooru cards: lookup failed', err);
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

// The box around the thumbnail's link (the button beside the link, not in it: a click must not open the post).
function previewBox(article: Element): HTMLElement | null {
    return article.querySelector<HTMLElement>('.post-preview-container')
        ?? article.querySelector('a.post-preview-link')?.parentElement
        ?? null;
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

import '@/components/panel/panel.css';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import type { ArtistStatus, WorkStatus } from '@/utils/types';
import { bindings, describeBinding, undoHint } from '@/utils/hotkeys';
import { onUndoChange, undoLast } from '@/utils/undo';
import { undoMs, watchSettings } from '@/utils/settings';
import { toggleArtistStatus, toggleWorkStatus } from '@/utils/actions';
import { type ArtistState, type PageState, type SaveState, currentArtist, getState, isBusy, subscribe } from '@/utils/state';
import { openQueued, queueNeighbour, queuePosition } from '@/utils/queue';
import { artistWorksUrl } from '@/utils/site';
import { sendMessage, type FoundWork, type LookAlike } from '@/utils/messaging';
import { findOtherCopy, loadCopies, mergeWithOpen, splitCopy, type CopySource } from '@/utils/merge';
import { answerNotSame, loadLookAlikes } from '@/utils/look-alikes';


export async function createPanel(ctx: ContentScriptContext) {
    const ui = await createShadowRootUi(ctx, {
        name: 'art-doomscroll-panel',
        position: 'overlay',
        anchor: 'body',
        onMount(container) {
            // A constant template, no interpolated values: Firefox's add-on linter flags any value put into innerHTML.
            container.innerHTML = `
                <div class="dock">
                <div class="queue-bar">
                    <button class="queue-nav" data-step="-1" title="Previous in queue (Shift+N, or ← on a queued work)" aria-label="Previous in queue"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
                    <span class="queue-label"></span>
                    <button class="queue-nav" data-step="1" title="Next in queue (N, or → on a queued work)" aria-label="Next in queue"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
                </div>
                <div class="undo-bar" hidden>
                    <span class="undo-text"></span>
                    <button class="undo-btn" title="Undo (Ctrl+Z)">Undo</button>
                    <span class="undo-timer"></span>
                </div>
                <div class="panel">
                    <span class="help">⌨<div class="help-popup"></div></span>
                    <button class="report" title="Report duplicate: the same work saved elsewhere" aria-label="Report duplicate" aria-expanded="false"><svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true"><rect x="2" y="2" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="6" y="6" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg></button>
                    <div class="title"></div>
                    <div class="artist-line">
                        <span class="artist"></span>
                        <a class="site-link" target="_blank" rel="noopener" title="The artist's works on the art-doomscroll site" hidden>In library ›</a>
                    </div>
                    <div class="artist-actions">
                        <button data-artist-status="Queued" class="queue" title="Check later">⏱ Later</button>
                        <button data-artist-status="Watching" class="follow" title="Follow">★ Follow</button>
                        <button data-artist-status="Seen" class="seen" title="Seen">✓ Seen</button>
                        <span class="row-status"></span>
                    </div>
                    <div class="actions">
                        <button data-status="Queued" class="queue" title="Later">⏱ Later</button>
                        <button data-status="Liked" class="like" title="Like">♥ Like</button>
                        <button data-status="Disliked" class="dislike" title="Dislike">✕ Dislike</button>
                        <span class="row-status"></span>
                    </div>
                    <div class="look-box" hidden>
                        <div class="look-head"></div>
                        <ul class="look-list"></ul>
                        <div class="look-error" hidden></div>
                    </div>
                    <div class="merge-box" hidden>
                        <div class="merge-copies" hidden>
                            <div class="merge-copies-head">Merged with</div>
                            <ul class="merge-copies-list"></ul>
                        </div>
                        <div class="merge-hint">The same work saved elsewhere? Paste the link of the other copy (Pixiv, X, Danbooru, ArtStation or DeviantArt) to merge them in your library.</div>
                        <form class="merge-form">
                            <input class="merge-url" type="url" placeholder="https://x.com/…/status/…" aria-label="Link to the other copy" />
                            <button type="submit" class="merge-find">Find</button>
                        </form>
                        <div class="merge-found" hidden>
                            <img class="merge-thumb" alt="" />
                            <div class="merge-found-text">
                                <div class="merge-found-title"></div>
                                <div class="merge-found-sub"></div>
                            </div>
                            <button class="merge-go">Merge</button>
                        </div>
                        <div class="merge-error" hidden></div>
                    </div>
                    <div class="signin-hint" hidden>Sign in via the extension popup to save works and artists</div>
                </div>
                </div>
            `;

            container.querySelector('.queue-bar')!.addEventListener('click', (e) => {
                const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-step]');
                const target = currentArtist(getState());
                if (!button || !target) return;
                openQueued(target.platform, button.dataset.step === '-1' ? -1 : 1);
            });

            container.querySelectorAll<HTMLButtonElement>('button[data-status], button[data-artist-status]').forEach((b) => {
                b.dataset.title = b.title;
            });

            container.querySelector('.undo-btn')!.addEventListener('click', () => void undoLast());

            // Report duplicate: ⧉ opens the box; Find looks the link up, Merge merges, Escape or ⧉ again closes.
            container.querySelector('.report')!.addEventListener('click', () => toggleMerge());
            const urlInput = container.querySelector<HTMLInputElement>('.merge-url')!;
            // Keys typed into the field stay here: the page must not take them as its shortcuts (X likes on L)
            // nor ours (they see the shadow host, not the field).
            for (const type of ['keydown', 'keyup', 'keypress'] as const) {
                urlInput.addEventListener(type, (e) => {
                    e.stopPropagation();
                    if (type === 'keydown' && (e as KeyboardEvent).key === 'Escape') toggleMerge(false);
                });
            }
            urlInput.addEventListener('input', () => showFound(null));
            container.querySelector('.merge-form')!.addEventListener('submit', async (e) => {
                e.preventDefault();
                if (!urlInput.value.trim() || mergeBusy) return;
                setMergeBusy(true, 'Looking…');
                const outcome = await findOtherCopy(urlInput.value);
                setMergeBusy(false);
                if (outcome.kind === 'found') showFound(outcome.work);
                else showMergeError(outcome.message);
            });
            container.querySelector('.merge-go')!.addEventListener('click', async () => {
                if (!found || mergeBusy) return;
                setMergeBusy(true, 'Merging…');
                const error = await mergeWithOpen(found);
                setMergeBusy(false);
                if (error) {
                    showMergeError(error);
                } else {
                    toggleMerge(false);
                    refreshLooks();
                }
            });

            container.querySelector('.actions')!.addEventListener('click', (e) => {
                const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-status]');
                if (!button) return;
                toggleWorkStatus(button.dataset.status as WorkStatus);
            });

            container.querySelector('.artist-actions')!.addEventListener('click', (e) => {
                const button = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-artist-status]');
                if (!button) return;
                toggleArtistStatus(button.dataset.artistStatus as ArtistStatus);
            });

            // "In library ›": a plain click opens the site through the background, signed in as this user (a handoff
            // code). Ctrl / middle click keep the browser's default: the site then uses its own session.
            container.querySelector<HTMLAnchorElement>('.site-link')!.addEventListener('click', (e) => {
                if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                sendMessage('openSite', { url: (e.currentTarget as HTMLAnchorElement).href });
            });

            // One line per hotkey, as text nodes separated by <br>; again when the settings change.
            const help = container.querySelector('.help-popup')!;
            const renderHelp = () => {
                const lines = [...bindings().map(describeBinding), undoHint()];
                help.replaceChildren(...lines.flatMap((line, i) => (i === 0 ? [line] : [document.createElement('br'), line])));
            };
            renderHelp();
            ctx.onInvalidated(watchSettings(renderHelp));
        },
    });

    let mounted = false;
    // Report duplicate: open for this work (its externalId), the copy found, a request in flight.
    let mergeFor: string | null = null;
    let found: FoundWork | null = null;
    let mergeBusy = false;

    // Confirm Duplicates: my works with the same picture as the open work (its externalId), loaded once per work.
    let lookFor: string | null = null;
    let looks: LookAlike[] = [];
    let lookBusy = false;

    function refreshLooks() {
        const key = lookFor;
        if (!key) return;
        void loadLookAlikes().then((items) => {
            if (lookFor !== key) return;
            looks = items;
            showLooks();
        });
    }

    // One row per look-alike: thumbnail (same platform only), title, where and why, Same / Not same.
    function showLooks(error = '') {
        const root = ui.uiContainer;
        const box = root.querySelector<HTMLElement>('.look-box')!;
        box.hidden = looks.length === 0 && !error;
        root.querySelector('.look-head')!.textContent = looks.length === 1
            ? 'Looks like a work in your library'
            : `Looks like ${looks.length} works in your library`;
        const errorEl = root.querySelector<HTMLElement>('.look-error')!;
        errorEl.textContent = error;
        errorEl.hidden = !error;
        const openPlatform = getState().work?.platform;
        root.querySelector('.look-list')!.replaceChildren(...looks.map((item) => {
            const li = document.createElement('li');
            const thumb = document.createElement('img');
            thumb.className = 'merge-thumb';
            thumb.alt = '';
            // Only from the same platform: the page may not load another platform's images.
            if (item.work.platform === openPlatform && item.work.thumbnailUrl) {
                thumb.referrerPolicy = 'origin';
                thumb.src = item.work.thumbnailUrl;
            } else {
                thumb.hidden = true;
            }
            const text = document.createElement('div');
            text.className = 'merge-found-text';
            const title = document.createElement('a');
            title.className = 'merge-found-title look-title';
            title.href = item.work.url;
            title.target = '_blank';
            title.rel = 'noopener';
            title.textContent = item.work.title || 'Untitled';
            const sub = document.createElement('div');
            sub.className = 'merge-found-sub';
            sub.textContent = `${item.work.platform} · ${item.work.status} · ${item.reason}`;
            text.append(title, sub);
            const same = document.createElement('button');
            same.className = 'look-same';
            same.textContent = 'Same';
            same.title = 'The same work: merge them in your library (Undo splits them again)';
            const notSame = document.createElement('button');
            notSame.className = 'look-not-same';
            notSame.textContent = 'Not same';
            notSame.title = 'Different works: not suggested again';
            same.addEventListener('click', async () => {
                if (lookBusy) return;
                lookBusy = same.disabled = notSame.disabled = true;
                same.textContent = 'Merging…';
                const error = await mergeWithOpen(item.work);
                lookBusy = false;
                if (error) {
                    same.disabled = notSame.disabled = false;
                    same.textContent = 'Same';
                    showLooks(error);
                    return;
                }
                looks = looks.filter((l) => l !== item);
                showLooks();
            });
            notSame.addEventListener('click', async () => {
                if (lookBusy) return;
                lookBusy = same.disabled = notSame.disabled = true;
                await answerNotSame(item);
                lookBusy = false;
                looks = looks.filter((l) => l !== item);
                showLooks();
            });
            li.append(thumb, text, same, notSame);
            return li;
        }));
    }

    function toggleMerge(open = mergeFor === null) {
        const root = ui.uiContainer;
        const work = getState().work;
        mergeFor = open && work ? work.externalId : null;
        root.querySelector<HTMLElement>('.merge-box')!.hidden = mergeFor === null;
        root.querySelector('.report')!.setAttribute('aria-expanded', String(mergeFor !== null));
        root.querySelector('.report')!.classList.toggle('active', mergeFor !== null);
        const input = root.querySelector<HTMLInputElement>('.merge-url')!;
        input.value = '';
        showFound(null);
        showCopies([]);
        if (mergeFor) {
            input.focus();
            const forWork = mergeFor;
            void loadCopies().then((copies) => { if (mergeFor === forWork) showCopies(copies); });
        }
    }

    // The open work's other copies, each with Split off (a list built from DOM nodes, no innerHTML).
    function showCopies(copies: CopySource[]) {
        const root = ui.uiContainer;
        root.querySelector<HTMLElement>('.merge-copies')!.hidden = copies.length === 0;
        root.querySelector('.merge-hint')!.textContent = copies.length > 0
            ? 'Another copy? Paste its link (Pixiv, X, Danbooru, ArtStation or DeviantArt) to merge it too.'
            : 'The same work saved elsewhere? Paste the link of the other copy (Pixiv, X, Danbooru, ArtStation or DeviantArt) to merge them in your library.';
        root.querySelector('.merge-copies-list')!.replaceChildren(...copies.map((copy) => {
            const li = document.createElement('li');
            const link = document.createElement('a');
            link.href = copy.url;
            link.target = '_blank';
            link.rel = 'noopener';
            link.textContent = copy.platform;
            const status = document.createElement('span');
            status.className = 'merge-copy-status';
            status.textContent = copy.status;
            const split = document.createElement('button');
            split.className = 'merge-split';
            split.textContent = 'Split off';
            split.title = 'Take this copy out: a work of its own again, with its status';
            split.addEventListener('click', async () => {
                if (mergeBusy) return;
                setMergeBusy(true);
                split.disabled = true;
                const error = await splitCopy(copy);
                setMergeBusy(false);
                if (error) {
                    split.disabled = false;
                    showMergeError(error);
                } else {
                    toggleMerge(false);
                }
            });
            li.append(link, status, split);
            return li;
        }));
    }

    function showFound(work: FoundWork | null) {
        const root = ui.uiContainer;
        found = work;
        root.querySelector<HTMLElement>('.merge-error')!.hidden = true;
        root.querySelector<HTMLElement>('.merge-found')!.hidden = !work;
        root.querySelector<HTMLElement>('.merge-find')!.hidden = !!work;
        if (!work) return;
        const thumb = root.querySelector<HTMLImageElement>('.merge-thumb')!;
        // Only from the same platform: the page may not load another platform's images.
        const sameSite = work.platform === getState().work?.platform && work.thumbnailUrl;
        thumb.hidden = !sameSite;
        if (sameSite) {
            thumb.referrerPolicy = 'origin';
            thumb.src = work.thumbnailUrl!;
        }
        root.querySelector('.merge-found-title')!.textContent = work.title || 'Untitled';
        root.querySelector('.merge-found-sub')!.textContent = `${work.platform} · ${work.status}`;
    }

    function showMergeError(message: string) {
        const el = ui.uiContainer.querySelector<HTMLElement>('.merge-error')!;
        el.textContent = message;
        el.hidden = false;
    }

    function setMergeBusy(busy: boolean, text = '') {
        mergeBusy = busy;
        const root = ui.uiContainer;
        const find = root.querySelector<HTMLButtonElement>('.merge-find')!;
        const go = root.querySelector<HTMLButtonElement>('.merge-go')!;
        find.disabled = go.disabled = busy;
        find.textContent = busy && !found ? text : 'Find';
        go.textContent = busy && found ? text : 'Merge';
    }

    function render(s: PageState) {
        const target = currentArtist(s);
        if (!target) {
            if (mounted) { ui.remove(); mounted = false; }
            return;
        }
        if (!mounted) { ui.mount(); mounted = true; }

        const root = ui.uiContainer;
        const name = target.artist.displayName ?? target.artist.externalId;

        if (s.work) {
            root.querySelector('.title')!.textContent = s.work.title ?? '(untitled)';
            root.querySelector('.artist')!.textContent = `by ${name}`;
        } else {
            root.querySelector('.title')!.textContent = name;
            root.querySelector('.artist')!.textContent = target.artist.handle ? `@${target.artist.handle}` : '';
        }

        // "In library ›": the artist's works on the site, once the artist is in my library (its id is known).
        const siteLink = root.querySelector<HTMLAnchorElement>('.site-link')!;
        const savedArtistId = s.artist.kind === 'saved' ? s.artist.artistId : null;
        siteLink.hidden = s.signedOut || savedArtistId === null;
        if (savedArtistId) siteLink.href = artistWorksUrl(savedArtistId);

        root.querySelector<HTMLElement>('.artist-actions')!.hidden = s.signedOut;
        root.querySelector<HTMLElement>('.actions')!.hidden = s.signedOut || !s.work;
        root.querySelector<HTMLElement>('.signin-hint')!.hidden = !s.signedOut;
        // Report duplicate: for an open work, signed in; closes when the page moves to another work.
        root.querySelector<HTMLElement>('.report')!.hidden = s.signedOut || !s.work;
        if (mergeFor !== null && (s.signedOut || s.work?.externalId !== mergeFor)) toggleMerge(false);
        // Confirm Duplicates: asked once for each work opened while signed in.
        const lookKey = !s.signedOut && s.work ? s.work.externalId : null;
        if (lookKey !== lookFor) {
            lookFor = lookKey;
            looks = [];
            showLooks();
            refreshLooks();
        }
        renderQueueBar(root, s);

        const current = s.save.kind === 'saved' || s.save.kind === 'saving' ? s.save.status : null;
        root.querySelectorAll<HTMLButtonElement>('button[data-status]').forEach((b) => {
            const active = b.dataset.status === current;
            b.disabled = isBusy(s.save);
            b.classList.toggle('active', active);
            b.setAttribute('aria-pressed', String(active));
            b.title = active ? 'Click again to remove' : b.dataset.title ?? '';
        });

        const artistCurrent = s.artist.kind === 'saved' || s.artist.kind === 'saving' ? s.artist.status : null;
        root.querySelectorAll<HTMLButtonElement>('button[data-artist-status]').forEach((b) => {
            const active = b.dataset.artistStatus === artistCurrent;
            b.disabled = isBusy(s.artist);
            b.classList.toggle('active', active);
            b.setAttribute('aria-pressed', String(active));
            b.title = active ? 'Click again to remove' : b.dataset.title ?? '';
        });

        setRowStatus(root.querySelector('.actions .row-status')!, s.save);
        setRowStatus(root.querySelector('.artist-actions .row-status')!, s.artist);
    }

    subscribe(render);

    // The undo bar: shown while a change can be undone, with a line that runs down over undoMs().
    onUndoChange((entry) => {
        if (!mounted) return;
        const bar = ui.uiContainer.querySelector<HTMLElement>('.undo-bar')!;
        bar.hidden = !entry;
        if (!entry) return;
        bar.querySelector('.undo-text')!.textContent = entry.text;
        const timer = bar.querySelector<HTMLElement>('.undo-timer')!;
        timer.style.animation = 'none';
        void timer.offsetWidth; // restart the animation for a new entry
        timer.style.animation = `undo-countdown ${undoMs()}ms linear forwards`;
    });
}

function renderQueueBar(root: HTMLElement, s: PageState) {
    const bar = root.querySelector<HTMLElement>('.queue-bar')!;
    const label = root.querySelector<HTMLElement>('.queue-label')!;
    const [prev, next] = root.querySelectorAll<HTMLButtonElement>('.queue-nav');

    bar.hidden = s.signedOut || s.queue.kind === 'idle';
    label.title = '';

    switch (s.queue.kind) {
        case 'loading':
            label.textContent = 'Loading queue…';
            break;
        case 'error':
            label.textContent = 'Queue unavailable';
            label.title = 'Could not load the queue. It is reloaded on the next page.';
            break;
        case 'ready': {
            const { total } = s.queue;
            const position = queuePosition(s);
            if (total === 0) {
                label.textContent = 'Queue is empty';
            } else {
                label.replaceChildren(
                    ...(position !== null ? [strong(String(position)), ` of ${total}`] : [strong(String(total)), ' left in queue']),
                );
            }
            break;
        }
    }

    // Arrows only when there is a loaded, non-empty queue to move through: not while loading, on error or when empty.
    const showArrows = s.queue.kind === 'ready' && s.queue.total > 0;
    prev!.hidden = !showArrows;
    next!.hidden = !showArrows;
    prev!.disabled = queueNeighbour(s, -1) === null;
    next!.disabled = queueNeighbour(s, 1) === null;
}

function strong(text: string): HTMLElement {
    const el = document.createElement('b');
    el.textContent = text;
    return el;
}

function setRowStatus(el: Element, s: SaveState | ArtistState) {
    el.classList.toggle('busy', isBusy(s));
    el.classList.toggle('error', s.kind === 'error');
    el.setAttribute('title', s.kind === 'error' ? s.message : '');
}
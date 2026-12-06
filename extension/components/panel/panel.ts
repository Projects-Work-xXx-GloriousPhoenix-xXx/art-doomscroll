import '@/components/panel/panel.css';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import type { ArtistStatus, WorkStatus } from '@/utils/types';
import { bindings, describeBinding } from '@/utils/hotkeys';
import { toggleArtistStatus, toggleWorkStatus } from '@/utils/actions';
import { type ArtistState, type PageState, type SaveState, currentArtist, isBusy, subscribe } from '@/utils/state';

export async function createPanel(ctx: ContentScriptContext) {
    const ui = await createShadowRootUi(ctx, {
        name: 'art-doomscroll-panel',
        position: 'overlay',
        anchor: 'body',
        onMount(container) {
            container.innerHTML = `
                <div class="panel">
                    <span class="help">⌨<div class="help-popup"></div></span>
                    <div class="title"></div>
                    <div class="artist"></div>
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
                    <div class="signin-hint" hidden>Sign in via the extension popup to save works and artists</div>
                    <div class="hint"></div>
                </div>
            `;

            container.querySelectorAll<HTMLButtonElement>('button[data-status], button[data-artist-status]').forEach((b) => {
                b.dataset.title = b.title;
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

            container.querySelector('.help-popup')!.innerHTML = bindings.map(describeBinding).join('<br>');
        },
    });

    let mounted = false;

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

        root.querySelector<HTMLElement>('.artist-actions')!.hidden = s.signedOut;
        root.querySelector<HTMLElement>('.actions')!.hidden = s.signedOut || !s.work;
        root.querySelector<HTMLElement>('.signin-hint')!.hidden = !s.signedOut;
        root.querySelector('.hint')!.textContent = s.notice ?? '';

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
}

function setRowStatus(el: Element, s: SaveState | ArtistState) {
    el.classList.toggle('busy', isBusy(s));
    el.classList.toggle('error', s.kind === 'error');
    el.setAttribute('title', s.kind === 'error' ? s.message : '');
}
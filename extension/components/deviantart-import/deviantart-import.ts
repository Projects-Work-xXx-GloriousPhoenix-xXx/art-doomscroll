import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { buildDeviantArtImportFile, fetchMe, readFavourites, readWatching, type DeviantArtMe } from '@/utils/deviantart/import';
import { sendMessage, type ImportResult } from '@/utils/messaging';
import { getState } from '@/utils/state';
import { isNotSignedIn } from '@/utils/errors';
import { libraryUrl } from '@/utils/site';
import { loadQueue } from '@/utils/queue';
import { button, checkbox, mountImportDialog, p, progress } from '@/components/import-dialog/import-dialog';

// "Import from DeviantArt": a dialog over the DeviantArt page, opened by the #art-doomscroll-import fragment (the
// popup's Import list, the site's Settings), as Import from ArtStation. Reads my favourites (my favourites pages)
// and the artists I watch (DeviantArt's own JSON, with the page's session), asks the API what importing them would
// do (dry run), then imports them. See docs/extension.md, Import from DeviantArt.

export const IMPORT_HASH = '#art-doomscroll-import';

type View =
    | { kind: 'signedOut' }
    | { kind: 'loading' }
    | { kind: 'choose'; me: DeviantArtMe }
    | { kind: 'reading'; label: string; read: number; total: number }
    | { kind: 'checking' }
    | { kind: 'preview'; result: ImportResult }
    | { kind: 'importing' }
    | { kind: 'done'; result: ImportResult }
    | { kind: 'error'; message: string };

let open = false;

export async function openDeviantArtImport(ctx: ContentScriptContext): Promise<void> {
    if (open) return;
    open = true;
    const abort = new AbortController();
    let file: ReturnType<typeof buildDeviantArtImportFile> | null = null;
    let view: View = { kind: 'loading' };

    const dialog = await mountImportDialog(ctx, 'Import from DeviantArt');
    const { content, buttons } = dialog;

    const close = () => {
        if (!open) return;
        abort.abort(new DOMException('Closed', 'AbortError'));
        window.removeEventListener('keydown', onKeyRef);
        dialog.remove();
        open = false;
    };
    // Escape closes, except while importing (the request is already sent).
    const onKeyRef = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && view.kind !== 'importing') close();
    };
    window.addEventListener('keydown', onKeyRef);
    ctx.onInvalidated(close);

    const show = (next: View) => {
        view = next;
        render();
    };

    function render() {
        switch (view.kind) {
            case 'signedOut':
                content.replaceChildren(p('Sign in via the extension popup first, then open this again.'));
                buttons.replaceChildren(button('Close', close, 'primary'));
                break;
            case 'loading':
                content.replaceChildren(p('Looking at your DeviantArt account…', 'muted'));
                buttons.replaceChildren(button('Cancel', close));
                break;
            case 'choose': {
                const { me } = view;
                const choice = { likes: me.favourites > 0, following: me.watching > 0 };
                const next = button('Continue', () => void read(me, choice), 'primary');
                const update = () => { next.disabled = !choice.likes && !choice.following; };
                content.replaceChildren(
                    p('What you saved on DeviantArt goes into your library. What is already there keeps its status.', 'muted'),
                    checkbox(`Favourites (${me.favourites}) → ♥ Liked`, choice.likes, me.favourites === 0,
                        (v) => { choice.likes = v; update(); }),
                    checkbox(`Watched artists (${me.watching}) → ★ Follow`, choice.following, me.watching === 0,
                        (v) => { choice.following = v; update(); }),
                );
                update();
                buttons.replaceChildren(button('Cancel', close), next);
                break;
            }
            case 'reading':
                content.replaceChildren(p(`Reading ${view.label}… ${view.read} / ${view.total}`), progress(view.read, view.total),
                    p('DeviantArt gives 10–24 favourites a page (a whole page each) and 24 artists at a time; a thousand favourites take a few minutes.', 'muted'));
                buttons.replaceChildren(button('Cancel', close));
                break;
            case 'checking':
                content.replaceChildren(p('Checking what is new…', 'muted'));
                buttons.replaceChildren(button('Cancel', close));
                break;
            case 'preview': {
                const { works, artists } = view.result;
                content.replaceChildren(
                    p(`Works: ${works.added} new, ${works.unchanged} already in your library.`),
                    p(`Artists: ${artists.added} new, ${artists.unchanged} already in your library.`),
                );
                const go = button('Import', () => void runImport(), 'primary');
                go.disabled = works.added + artists.added === 0;
                buttons.replaceChildren(button('Cancel', close), go);
                break;
            }
            case 'importing':
                content.replaceChildren(p('Importing…', 'muted'));
                buttons.replaceChildren();
                break;
            case 'done':
                content.replaceChildren(p(`Added ${view.result.works.added} works and ${view.result.artists.added} artists to your library.`));
                buttons.replaceChildren(
                    button('Close', close),
                    button('Open library', () => {
                        void sendMessage('openSite', { url: libraryUrl() });
                        close();
                    }, 'primary'),
                );
                break;
            case 'error':
                content.replaceChildren(p(view.message, 'error'));
                buttons.replaceChildren(button('Close', close, 'primary'));
                break;
        }
    }

    async function start() {
        if (getState().signedOut) return show({ kind: 'signedOut' });
        try {
            const me = await fetchMe(abort.signal);
            if (!me) return show({ kind: 'error', message: 'Sign in to DeviantArt first, then open this again.' });
            show({ kind: 'choose', me });
        } catch (e) {
            fail(e);
        }
    }

    async function read(me: DeviantArtMe, choice: { likes: boolean; following: boolean }) {
        try {
            const progressOf = (label: string) => (read: number, total: number) =>
                show({ kind: 'reading', label, read, total });
            const liked = choice.likes
                ? await readFavourites(me, abort.signal, progressOf('favourites'))
                : [];
            const followed = choice.following
                ? await readWatching(me, abort.signal, progressOf('watched artists'))
                : [];
            file = buildDeviantArtImportFile(liked, followed);
            show({ kind: 'checking' });
            const result = await sendMessage('importLibrary', { file, dryRun: true });
            if (abort.signal.aborted) return;
            show({ kind: 'preview', result });
        } catch (e) {
            fail(e);
        }
    }

    async function runImport() {
        if (!file) return;
        show({ kind: 'importing' });
        try {
            const result = await sendMessage('importLibrary', { file, dryRun: false });
            show({ kind: 'done', result });
            // Statuses on this page may change: reload them.
            loadQueue('DeviantArt');
        } catch (e) {
            fail(e);
        }
    }

    function fail(e: unknown) {
        if (abort.signal.aborted) return;
        if (isNotSignedIn(e)) return show({ kind: 'signedOut' });
        console.warn('art-doomscroll: import from DeviantArt failed', e);
        show({ kind: 'error', message: `Import failed: ${e instanceof Error ? e.message : String(e)}` });
    }

    render();
    await start();
}

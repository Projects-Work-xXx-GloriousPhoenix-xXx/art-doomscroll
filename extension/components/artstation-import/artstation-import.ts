import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { buildArtStationImportFile, fetchMe, readFollowing, readLikes, type ArtStationMe } from '@/utils/artstation/import';
import { sendMessage, type ImportResult } from '@/utils/messaging';
import { getState } from '@/utils/state';
import { isNotSignedIn } from '@/utils/errors';
import { libraryUrl } from '@/utils/site';
import { loadQueue } from '@/utils/queue';
import { button, checkbox, mountImportDialog, p, progress } from '@/components/import-dialog/import-dialog';

// "Import from ArtStation": a dialog over the ArtStation page, opened by the #art-doomscroll-import fragment (the
// popup's Import list, the site's Settings), as Import from Danbooru. Reads my likes and the artists I follow from
// the JSON ArtStation's profile tabs load, asks the API what importing them would do (dry run), then imports them.
// See docs/extension.md, Import from ArtStation.

export const IMPORT_HASH = '#art-doomscroll-import';

type View =
    | { kind: 'signedOut' }
    | { kind: 'loading' }
    | { kind: 'choose'; me: ArtStationMe }
    | { kind: 'reading'; label: string; read: number; total: number }
    | { kind: 'checking' }
    | { kind: 'preview'; result: ImportResult }
    | { kind: 'importing' }
    | { kind: 'done'; result: ImportResult }
    | { kind: 'error'; message: string };

let open = false;

export async function openArtStationImport(ctx: ContentScriptContext): Promise<void> {
    if (open) return;
    open = true;
    const abort = new AbortController();
    let file: ReturnType<typeof buildArtStationImportFile> | null = null;
    let view: View = { kind: 'loading' };

    const dialog = await mountImportDialog(ctx, 'Import from ArtStation');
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
                content.replaceChildren(p('Looking at your ArtStation account…', 'muted'));
                buttons.replaceChildren(button('Cancel', close));
                break;
            case 'choose': {
                const { me } = view;
                const choice = { likes: me.likes > 0, following: me.following > 0 };
                const next = button('Continue', () => void read(me, choice), 'primary');
                const update = () => { next.disabled = !choice.likes && !choice.following; };
                content.replaceChildren(
                    p('What you saved on ArtStation goes into your library. What is already there keeps its status.', 'muted'),
                    checkbox(`Likes (${me.likes}) → ♥ Liked`, choice.likes, me.likes === 0,
                        (v) => { choice.likes = v; update(); }),
                    checkbox(`Followed artists (${me.following}) → ★ Follow`, choice.following, me.following === 0,
                        (v) => { choice.following = v; update(); }),
                );
                update();
                buttons.replaceChildren(button('Cancel', close), next);
                break;
            }
            case 'reading':
                content.replaceChildren(p(`Reading ${view.label}… ${view.read} / ${view.total}`), progress(view.read, view.total),
                    p('ArtStation gives 50 likes or 20 artists at a time; a few thousand take a minute or two.', 'muted'));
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
            if (!me) return show({ kind: 'error', message: 'Sign in to ArtStation first, then open this again.' });
            show({ kind: 'choose', me });
        } catch (e) {
            fail(e);
        }
    }

    async function read(me: ArtStationMe, choice: { likes: boolean; following: boolean }) {
        try {
            const progressOf = (label: string) => (read: number, total: number) =>
                show({ kind: 'reading', label, read, total });
            const liked = choice.likes
                ? await readLikes(me.username, me.likes, abort.signal, progressOf('likes'))
                : [];
            const followed = choice.following
                ? await readFollowing(me.username, me.following, abort.signal, progressOf('followed artists'))
                : [];
            file = buildArtStationImportFile(liked, followed);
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
            loadQueue('ArtStation');
        } catch (e) {
            fail(e);
        }
    }

    function fail(e: unknown) {
        if (abort.signal.aborted) return;
        if (isNotSignedIn(e)) return show({ kind: 'signedOut' });
        console.warn('art-doomscroll: import from ArtStation failed', e);
        show({ kind: 'error', message: `Import failed: ${e instanceof Error ? e.message : String(e)}` });
    }

    render();
    await start();
}

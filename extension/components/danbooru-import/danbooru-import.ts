import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { buildDanbooruImportFile, fetchProfile, readFavorites, type DanbooruProfile } from '@/utils/danbooru/favorites';
import { sendMessage, type ImportResult } from '@/utils/messaging';
import { getState } from '@/utils/state';
import { isNotSignedIn } from '@/utils/errors';
import { libraryUrl } from '@/utils/site';
import { loadQueue } from '@/utils/queue';
import { button, checkbox, mountImportDialog, p, progress } from '@/components/import-dialog/import-dialog';

// "Import from Danbooru": a dialog over the Danbooru page, opened by the #art-doomscroll-import fragment (the popup's
// Import list, the site's Settings), as Import from Pixiv. Reads my favorites from Danbooru's JSON API, asks the API
// what importing them would do (dry run), then imports them as Liked works. Danbooru has no follows: no artists.
// See docs/extension.md, Import from Danbooru.

export const IMPORT_HASH = '#art-doomscroll-import';

type View =
    | { kind: 'signedOut' }
    | { kind: 'loading' }
    | { kind: 'choose'; profile: DanbooruProfile }
    | { kind: 'reading'; read: number; total: number }
    | { kind: 'checking' }
    | { kind: 'preview'; result: ImportResult; skipped: number }
    | { kind: 'importing' }
    | { kind: 'done'; result: ImportResult }
    | { kind: 'error'; message: string };

let open = false;

export async function openDanbooruImport(ctx: ContentScriptContext): Promise<void> {
    if (open) return;
    open = true;
    const abort = new AbortController();
    let file: ReturnType<typeof buildDanbooruImportFile> | null = null;
    let view: View = { kind: 'loading' };

    const dialog = await mountImportDialog(ctx, 'Import from Danbooru');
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
                content.replaceChildren(p('Looking at your Danbooru account…', 'muted'));
                buttons.replaceChildren(button('Cancel', close));
                break;
            case 'choose': {
                const profile = view.profile;
                let favorites = profile.favorites > 0;
                const next = button('Continue', () => void read(profile), 'primary');
                const update = () => { next.disabled = !favorites; };
                content.replaceChildren(
                    p('What you saved on Danbooru goes into your library. What is already there keeps its status.', 'muted'),
                    checkbox(`Favorites (${profile.favorites}) → ♥ Liked`, favorites, profile.favorites === 0,
                        (v) => { favorites = v; update(); }),
                    p('Danbooru has no follows; the artists come with their works.', 'muted'),
                );
                update();
                buttons.replaceChildren(button('Cancel', close), next);
                break;
            }
            case 'reading':
                content.replaceChildren(p(`Reading favorites… ${view.read} / ${view.total}`), progress(view.read, view.total),
                    p('Danbooru is asked 200 at a time; a few thousand take under a minute.', 'muted'));
                buttons.replaceChildren(button('Cancel', close));
                break;
            case 'checking':
                content.replaceChildren(p('Checking what is new…', 'muted'));
                buttons.replaceChildren(button('Cancel', close));
                break;
            case 'preview': {
                const { works } = view.result;
                content.replaceChildren(
                    p(`Works: ${works.added} new, ${works.unchanged} already in your library.`),
                    ...(view.skipped ? [p(`${view.skipped} deleted or hidden posts are skipped.`, 'muted')] : []),
                );
                const go = button('Import', () => void runImport(), 'primary');
                go.disabled = works.added === 0;
                buttons.replaceChildren(button('Cancel', close), go);
                break;
            }
            case 'importing':
                content.replaceChildren(p('Importing…', 'muted'));
                buttons.replaceChildren();
                break;
            case 'done':
                content.replaceChildren(p(`Added ${view.result.works.added} works to your library.`));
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
            const profile = await fetchProfile(abort.signal);
            if (!profile) return show({ kind: 'error', message: 'Sign in to Danbooru first, then open this again.' });
            show({ kind: 'choose', profile });
        } catch (e) {
            fail(e);
        }
    }

    async function read(profile: DanbooruProfile) {
        try {
            show({ kind: 'reading', read: 0, total: profile.favorites });
            const { works, skipped } = await readFavorites(profile.name, profile.favorites, abort.signal,
                (read, total) => show({ kind: 'reading', read, total }));
            file = buildDanbooruImportFile(works);
            show({ kind: 'checking' });
            const result = await sendMessage('importLibrary', { file, dryRun: true });
            if (abort.signal.aborted) return;
            show({ kind: 'preview', result, skipped });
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
            loadQueue('Danbooru');
        } catch (e) {
            fail(e);
        }
    }

    function fail(e: unknown) {
        if (abort.signal.aborted) return;
        if (isNotSignedIn(e)) return show({ kind: 'signedOut' });
        console.warn('art-doomscroll: import from Danbooru failed', e);
        show({ kind: 'error', message: `Import failed: ${e instanceof Error ? e.message : String(e)}` });
    }

    render();
    await start();
}

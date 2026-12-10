import '@/components/pixiv-import/pixiv-import.css';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { buildImportFile, fetchTotals, readBookmarks, readFollowing, type BookmarkedWork, type PixivTotals, type Profile } from '@/utils/pixiv/bookmarks';
import { sendMessage, type ImportResult } from '@/utils/messaging';
import { getState } from '@/utils/state';
import { isNotSignedIn } from '@/utils/errors';
import { libraryUrl } from '@/utils/site';
import { loadQueue } from '@/utils/queue';

// "Import from Pixiv": a dialog over the Pixiv page, opened by the #art-doomscroll-import fragment (the popup's
// button, the site's Settings). Reads my bookmarks and followed artists from Pixiv, asks the API what importing
// them would do (dry run), then imports: bookmarks → Liked works, followed artists → Watching. What is already in
// the library keeps its status. See docs/extension.md, Import from Pixiv.

export const IMPORT_HASH = '#art-doomscroll-import';

interface Choice { publicBookmarks: boolean; privateBookmarks: boolean; following: boolean }

type View =
    | { kind: 'signedOut' }
    | { kind: 'loading' }
    | { kind: 'choose'; totals: PixivTotals }
    | { kind: 'reading'; label: string; read: number; total: number }
    | { kind: 'checking' }
    | { kind: 'preview'; result: ImportResult; skipped: number }
    | { kind: 'importing' }
    | { kind: 'done'; result: ImportResult }
    | { kind: 'error'; message: string };

let open = false;

// While the dialog is open the panel's hotkeys are off (handleHotkey): L or D would change the work behind it.
export function isPixivImportOpen(): boolean {
    return open;
}

export async function openPixivImport(ctx: ContentScriptContext): Promise<void> {
    if (open) return;
    open = true;
    const abort = new AbortController();
    let file: ReturnType<typeof buildImportFile> | null = null;
    let skipped = 0;
    let view: View = { kind: 'loading' };

    const ui = await createShadowRootUi(ctx, {
        name: 'art-doomscroll-import',
        position: 'overlay',
        anchor: 'body',
        onMount(container) {
            // A constant template; values go in with textContent (Firefox's add-on linter, as in the panel).
            container.innerHTML = `
                <div class="backdrop">
                    <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="ad-import-title">
                        <h2 id="ad-import-title">Import from Pixiv</h2>
                        <div class="content"></div>
                        <div class="buttons"></div>
                    </div>
                </div>
            `;
        },
    });
    ui.mount();
    const root = ui.uiContainer;
    const content = root.querySelector<HTMLElement>('.content')!;
    const buttons = root.querySelector<HTMLElement>('.buttons')!;

    const close = () => {
        if (!open) return;
        abort.abort(new DOMException('Closed', 'AbortError'));
        window.removeEventListener('keydown', onKeyRef);
        ui.remove();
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
                content.replaceChildren(p('Looking at your Pixiv account…', 'muted'));
                buttons.replaceChildren(button('Cancel', close));
                break;
            case 'choose': {
                const t = view.totals;
                const choice: Choice = {
                    publicBookmarks: t.publicBookmarks > 0,
                    privateBookmarks: t.privateBookmarks > 0,
                    following: t.following > 0,
                };
                const next = button('Continue', () => void read(t, choice), 'primary');
                const update = () => { next.disabled = !choice.publicBookmarks && !choice.privateBookmarks && !choice.following; };
                content.replaceChildren(
                    p('What you saved on Pixiv goes into your library. What is already there keeps its status.', 'muted'),
                    checkbox(`Public bookmarks (${t.publicBookmarks}) → ♥ Liked`, choice.publicBookmarks, t.publicBookmarks === 0,
                        (v) => { choice.publicBookmarks = v; update(); }),
                    checkbox(`Private bookmarks (${t.privateBookmarks}) → ♥ Liked`, choice.privateBookmarks, t.privateBookmarks === 0,
                        (v) => { choice.privateBookmarks = v; update(); }),
                    checkbox(`Followed artists (${t.following}) → ★ Follow`, choice.following, t.following === 0,
                        (v) => { choice.following = v; update(); }),
                );
                update();
                buttons.replaceChildren(button('Cancel', close), next);
                break;
            }
            case 'reading': {
                const bar = document.createElement('progress');
                bar.max = Math.max(view.total, 1);
                bar.value = view.read;
                content.replaceChildren(p(`${view.label}… ${view.read} / ${view.total}`), bar,
                    p('Pixiv is asked a page at a time; this takes a while for thousands.', 'muted'));
                buttons.replaceChildren(button('Cancel', close));
                break;
            }
            case 'checking':
                content.replaceChildren(p('Checking what is new…', 'muted'));
                buttons.replaceChildren(button('Cancel', close));
                break;
            case 'preview': {
                const { works, artists } = view.result;
                content.replaceChildren(
                    p(`Works: ${works.added} new, ${works.unchanged} already in your library.`),
                    p(`Artists: ${artists.added} new, ${artists.unchanged} already in your library.`),
                    ...(view.skipped ? [p(`${view.skipped} deleted or hidden works are skipped.`, 'muted')] : []),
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
            case 'done': {
                const { works, artists } = view.result;
                content.replaceChildren(p(`Added ${works.added} works and ${artists.added} artists to your library.`));
                buttons.replaceChildren(
                    button('Close', close),
                    button('Open library', () => {
                        void sendMessage('openSite', { url: libraryUrl() });
                        close();
                    }, 'primary'),
                );
                break;
            }
            case 'error':
                content.replaceChildren(p(view.message, 'error'));
                buttons.replaceChildren(button('Close', close, 'primary'));
                break;
        }
    }

    async function start() {
        if (getState().signedOut) return show({ kind: 'signedOut' });
        try {
            const totals = await fetchTotals(abort.signal);
            if (!totals) return show({ kind: 'error', message: 'Sign in to Pixiv first, then open this again.' });
            show({ kind: 'choose', totals });
        } catch (e) {
            fail(e);
        }
    }

    async function read(totals: PixivTotals, choice: Choice) {
        try {
            const bookmarked: BookmarkedWork[] = [];
            let followed: Profile[] = [];
            skipped = 0;
            for (const [rest, wanted, label] of [
                ['show', choice.publicBookmarks, 'Reading public bookmarks'],
                ['hide', choice.privateBookmarks, 'Reading private bookmarks'],
            ] as const) {
                if (!wanted) continue;
                show({ kind: 'reading', label, read: 0, total: rest === 'show' ? totals.publicBookmarks : totals.privateBookmarks });
                const part = await readBookmarks(totals.userId, rest, abort.signal,
                    (read, total) => show({ kind: 'reading', label, read, total }));
                bookmarked.push(...part.works);
                skipped += part.skipped;
            }
            if (choice.following) {
                const label = 'Reading followed artists';
                show({ kind: 'reading', label, read: 0, total: totals.following });
                followed = await readFollowing(totals.userId, abort.signal,
                    (read, total) => show({ kind: 'reading', label, read, total }));
            }
            file = buildImportFile(bookmarked, followed);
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
            // The queue does not change (imported works are Liked), but statuses on this page may: reload it.
            loadQueue('Pixiv');
        } catch (e) {
            fail(e);
        }
    }

    function fail(e: unknown) {
        if (abort.signal.aborted) return;
        if (isNotSignedIn(e)) return show({ kind: 'signedOut' });
        console.warn('art-doomscroll: import from Pixiv failed', e);
        show({ kind: 'error', message: `Import failed: ${e instanceof Error ? e.message : String(e)}` });
    }

    render();
    await start();
}

function p(text: string, className?: string): HTMLParagraphElement {
    const el = document.createElement('p');
    el.textContent = text;
    if (className) el.className = className;
    return el;
}

function button(label: string, onClick: () => void, className?: string): HTMLButtonElement {
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = label;
    if (className) el.className = className;
    el.addEventListener('click', onClick);
    return el;
}

function checkbox(label: string, checked: boolean, disabled: boolean, onChange: (value: boolean) => void): HTMLLabelElement {
    const el = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.disabled = disabled;
    input.addEventListener('change', () => onChange(input.checked));
    el.append(input, document.createTextNode(` ${label}`));
    return el;
}

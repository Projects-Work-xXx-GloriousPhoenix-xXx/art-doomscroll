import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { button, checkbox, mountImportDialog, p, progress } from '@/components/import-dialog/import-dialog';
import type { WorkPayload } from '@/utils/pixiv/api';
import { sendMessage, type ImportResult } from '@/utils/messaging';
import { getState } from '@/utils/state';
import { isNotSignedIn } from '@/utils/errors';
import { libraryUrl } from '@/utils/site';
import { loadQueue } from '@/utils/queue';
import { buildXImportFile, listPath, readFollowing, readPosts, waitForMe, type XList } from '@/utils/x/import';
import type { XMe } from '@/utils/x/post';

// "Import from X": a dialog over x.com, opened by the #art-doomscroll-import fragment (the popup, the site's
// Settings). Reads my likes, bookmarks and followed accounts by scrolling through them (utils/x/import.ts), asks the
// API what importing them would do (dry run), then imports: likes → Liked, bookmarks → Later unless liked, follows →
// Watching. The lists are on different pages: between them the tab goes to the next page, and the progress waits in
// sessionStorage (this tab only), where the dialog picks it up again. See docs/extension.md, Import from X.

export const IMPORT_HASH = '#art-doomscroll-import';
const PROGRESS_KEY = 'art-doomscroll-x-import';

interface Progress {
    me: XMe;
    // The lists still to read, in order; the current one first.
    steps: XList[];
    liked: WorkPayload[];
    bookmarked: WorkPayload[];
    followed: WorkPayload['artist'][];
    withoutMedia: number;
}

type View =
    | { kind: 'signedOut' }
    | { kind: 'loading' }
    | { kind: 'choose'; me: XMe }
    | { kind: 'opening'; label: string }
    | { kind: 'reading'; label: string; read: number; total: number | null }
    | { kind: 'checking' }
    | { kind: 'preview'; result: ImportResult; withoutMedia: number }
    | { kind: 'importing' }
    | { kind: 'done'; result: ImportResult }
    | { kind: 'error'; message: string };

const LABELS: Record<XList, string> = { likes: 'likes', bookmarks: 'bookmarks', following: 'followed accounts' };

let open = false;

// A reading left on another page of this tab: the content script resumes it on start.
export function hasXImportInProgress(): boolean {
    return loadProgress() !== null;
}

export async function openXImport(ctx: ContentScriptContext, { fresh }: { fresh: boolean }): Promise<void> {
    if (open) return;
    open = true;
    if (fresh) saveProgress(null);
    const abort = new AbortController();
    let file: ReturnType<typeof buildXImportFile> | null = null;
    let view: View = { kind: 'loading' };

    const dialog = await mountImportDialog(ctx, 'Import from X');
    const { content, buttons } = dialog;

    // Closing gives up the reading: its progress goes too.
    const close = () => {
        if (!open) return;
        abort.abort(new DOMException('Closed', 'AbortError'));
        saveProgress(null);
        window.removeEventListener('keydown', onKey, true);
        dialog.remove();
        open = false;
    };
    // Escape closes, except while importing (the request is already sent). Keys stay here: X's own shortcuts
    // (J, K, L…) must not act on the page behind.
    const onKey = (e: KeyboardEvent) => {
        e.stopPropagation();
        if (e.key === 'Escape' && view.kind !== 'importing') close();
    };
    window.addEventListener('keydown', onKey, true);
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
                content.replaceChildren(p('Looking at your X account…', 'muted'));
                buttons.replaceChildren(button('Cancel', close));
                break;
            case 'choose': {
                const { me } = view;
                const choice: Record<XList, boolean> = { likes: true, bookmarks: true, following: (me.following ?? 1) > 0 };
                const next = button('Continue', () => void begin(me, choice), 'primary');
                const update = () => { next.disabled = !choice.likes && !choice.bookmarks && !choice.following; };
                const count = (n: number | undefined) => (n === undefined ? '' : ` (${n})`);
                content.replaceChildren(
                    p('What you saved on X goes into your library. What is already there keeps its status. Only posts '
                        + 'with pictures or videos become works.', 'muted'),
                    checkbox(`Likes${count(me.likes)} → ♥ Liked`, choice.likes, false, (v) => { choice.likes = v; update(); }),
                    checkbox('Bookmarks → ⏱ Later (♥ Liked if also liked)', choice.bookmarks, false,
                        (v) => { choice.bookmarks = v; update(); }),
                    checkbox(`Followed accounts${count(me.following)} → ★ Follow`, choice.following, me.following === 0,
                        (v) => { choice.following = v; update(); }),
                    p('X has no way to list them quickly: this tab scrolls through each list and moves between your '
                        + 'Likes, Bookmarks and Following pages. Thousands take minutes; leave the tab open.', 'muted'),
                );
                update();
                buttons.replaceChildren(button('Cancel', close), next);
                break;
            }
            case 'opening':
                content.replaceChildren(p(`Opening your ${view.label}…`, 'muted'));
                buttons.replaceChildren(button('Cancel', close));
                break;
            case 'reading':
                content.replaceChildren(
                    p(`Reading your ${view.label}… ${view.read}${view.total !== null ? ` / ~${view.total}` : ''}`),
                    progress(view.read, view.total),
                    p('Scrolling through the list; keep this tab open.', 'muted'),
                );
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
                    ...(view.withoutMedia ? [p(`${view.withoutMedia} posts without pictures or videos are skipped.`, 'muted')] : []),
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
        const saved = loadProgress();
        if (saved) return void continueReading(saved);
        try {
            const me = await waitForMe(abort.signal);
            if (!me) return show({ kind: 'error', message: 'Sign in to X first, then open this again.' });
            show({ kind: 'choose', me });
        } catch (e) {
            fail(e);
        }
    }

    function begin(me: XMe, choice: Record<XList, boolean>) {
        const steps = (['likes', 'bookmarks', 'following'] as const).filter((list) => choice[list]);
        void continueReading({ me, steps, liked: [], bookmarked: [], followed: [], withoutMedia: 0 });
    }

    // Reads the lists left, one per page: on another page the tab goes there and the dialog continues after it loads.
    async function continueReading(progressState: Progress) {
        const state = progressState;
        try {
            while (state.steps.length > 0) {
                const list = state.steps[0]!;
                const path = listPath(list, state.me.handle);
                if (location.pathname !== path) {
                    saveProgress(state);
                    show({ kind: 'opening', label: LABELS[list] });
                    location.assign(path);
                    return;
                }
                const total = list === 'likes' ? state.me.likes ?? null : list === 'following' ? state.me.following ?? null : null;
                const onProgress = (read: number) => show({ kind: 'reading', label: LABELS[list], read, total });
                onProgress(0);
                if (list === 'following') {
                    state.followed = await readFollowing(abort.signal, onProgress);
                } else {
                    const { works, withoutMedia } = await readPosts(abort.signal, onProgress);
                    if (list === 'likes') state.liked = works;
                    else state.bookmarked = works;
                    state.withoutMedia += withoutMedia;
                }
                state.steps.shift();
                saveProgress(state);
            }
            saveProgress(null);
            file = buildXImportFile(state.liked, state.bookmarked, state.followed);
            show({ kind: 'checking' });
            const result = await sendMessage('importLibrary', { file, dryRun: true });
            if (abort.signal.aborted) return;
            show({ kind: 'preview', result, withoutMedia: state.withoutMedia });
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
            // Bookmarks come in as Later: the queue changes.
            loadQueue('X');
        } catch (e) {
            fail(e);
        }
    }

    function fail(e: unknown) {
        if (abort.signal.aborted) return;
        saveProgress(null);
        if (isNotSignedIn(e)) return show({ kind: 'signedOut' });
        console.warn('art-doomscroll: import from X failed', e);
        show({ kind: 'error', message: `Import failed: ${e instanceof Error ? e.message : String(e)}` });
    }

    render();
    await start();
}

function loadProgress(): Progress | null {
    try {
        const json = sessionStorage.getItem(PROGRESS_KEY);
        return json ? JSON.parse(json) as Progress : null;
    } catch {
        return null;
    }
}

function saveProgress(state: Progress | null) {
    try {
        if (state) sessionStorage.setItem(PROGRESS_KEY, JSON.stringify(state));
        else sessionStorage.removeItem(PROGRESS_KEY);
    } catch {
        // Storage full or blocked: the reading cannot move to the next page; it fails there with no progress.
    }
}

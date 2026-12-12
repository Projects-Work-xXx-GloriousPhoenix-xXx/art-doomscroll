import type { ArtistStatus, Platform, WorkStatus } from "@/utils/types";
import { setArtistStatus, setWorkStatus } from "@/utils/actions";
import { isQueuedWorkOpen, openQueued } from "@/utils/queue";
import { currentArtist, getState } from "@/utils/state";
import { currentUndo, undoLast, UNDO_MS } from "@/utils/undo";
import { isPixivImportOpen } from "@/components/pixiv-import/pixiv-import";

export const UNDO_HINT = `Ctrl+Z — undo the last change (for ${UNDO_MS / 1000} s)`;

// inQueueOnly: the key is ours only while the open work is from the queue; otherwise it stays Pixiv's
// (the arrows move between the artist's works there).
type Binding =
    | { code: string; shift: boolean; target: 'work'; status: WorkStatus }
    | { code: string; shift: boolean; target: 'artist'; status: ArtistStatus }
    | { code: string; shift: boolean; target: 'queue'; step: 1 | -1; inQueueOnly?: boolean };

const KEY_LABELS: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→' };

export const bindings: Binding[] = [
    { code: 'KeyQ', shift: false, target: 'work',   status: 'Queued' },
    { code: 'KeyL', shift: false, target: 'work',   status: 'Liked' },
    { code: 'KeyD', shift: false, target: 'work',   status: 'Disliked' },
    { code: 'KeyQ', shift: true,  target: 'artist', status: 'Queued' },
    { code: 'KeyF', shift: true,  target: 'artist', status: 'Watching' },
    { code: 'KeyS', shift: true,  target: 'artist', status: 'Seen' },
    { code: 'KeyN', shift: false, target: 'queue',  step: 1 },
    { code: 'KeyN', shift: true,  target: 'queue',  step: -1 },
    // Like N / Shift+N: work on any Pixiv page, so Shift+→ starts the queue too.
    { code: 'ArrowRight', shift: true, target: 'queue', step: 1 },
    { code: 'ArrowLeft',  shift: true, target: 'queue', step: -1 },
    { code: 'ArrowRight', shift: false, target: 'queue', step: 1,  inQueueOnly: true },
    { code: 'ArrowLeft',  shift: false, target: 'queue', step: -1, inQueueOnly: true },
];

// yieldToPage (X, whose own shortcuts use L, N, …): a key is ours only when it has something to act on here (the
// open work, the artist, a queued work for N); otherwise it goes to the page. Shift+arrows are always ours.
export function handleHotkey(e: KeyboardEvent, platform: Platform, { yieldToPage = false } = {}) {
    if (isTyping(e) || isPixivImportOpen()) return;
    // Ctrl+Z (Cmd+Z): ours only while the undo bar is shown; otherwise the page keeps it.
    if (e.code === 'KeyZ' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && currentUndo()) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) void undoLast();
        return;
    }
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;

    const binding = bindings.find((b) => b.code === e.code && b.shift === e.shiftKey);
    if (!binding) return;
    if (binding.target === 'queue' && binding.inQueueOnly && !isQueuedWorkOpen(getState())) return;
    if (yieldToPage && !hasTarget(binding)) return;

    e.preventDefault();
    e.stopPropagation();
    if (binding.target === 'queue') {
        openQueued(platform, binding.step);
    } else if (binding.target === 'work') {
        setWorkStatus(binding.status);
    } else {
        setArtistStatus(binding.status);
    }
}

function hasTarget(b: Binding): boolean {
    const s = getState();
    if (b.target === 'work') return s.work !== null;
    if (b.target === 'artist') return currentArtist(s) !== null;
    return b.code.startsWith('Arrow') || isQueuedWorkOpen(s);
}

// The real target, also inside a shadow root (the panel's Report duplicate field): e.target is the shadow host there.
function isTyping(e: KeyboardEvent): boolean {
    const target = e.composedPath()[0] ?? e.target;
    if (!(target instanceof HTMLElement)) return false;
    return target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
}

export function describeBinding(b: Binding): string {
    const key = (b.shift ? 'Shift+' : '') + (KEY_LABELS[b.code] ?? b.code.replace('Key', ''));
    if (b.target === 'queue') {
        const where = b.inQueueOnly ? ' (on a queued work)' : '';
        return `${key} — ${b.step === 1 ? 'next' : 'previous'} in queue${where}`;
    }
    
    return `${key} — ${b.target} ${b.status}`;
}
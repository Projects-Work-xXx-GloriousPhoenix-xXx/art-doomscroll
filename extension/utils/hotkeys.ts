import type { ArtistStatus, Platform, WorkStatus } from "@/utils/types";
import { setArtistStatus, setWorkStatus } from "@/utils/actions";
import { isQueuedWorkOpen, openQueued } from "@/utils/queue";
import { getState } from "@/utils/state";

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

export function handleHotkey(e: KeyboardEvent, platform: Platform) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    if (isTyping(e.target)) return;

    const binding = bindings.find((b) => b.code === e.code && b.shift === e.shiftKey);
    if (!binding) return;
    if (binding.target === 'queue' && binding.inQueueOnly && !isQueuedWorkOpen(getState())) return;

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

function isTyping(target: EventTarget | null): boolean {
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
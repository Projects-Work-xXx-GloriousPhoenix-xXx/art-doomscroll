import type { ArtistStatus, Platform, WorkStatus } from "@/utils/types";
import { openNextQueued, setArtistStatus, setWorkStatus } from "@/utils/actions";

type Binding =
    | { code: string; shift: boolean; target: 'work'; status: WorkStatus }
    | { code: string; shift: boolean; target: 'artist'; status: ArtistStatus }
    | { code: string; shift: boolean; target: 'queue' };

export const bindings: Binding[] = [
    { code: 'KeyQ', shift: false, target: 'work',   status: 'Queued' },
    { code: 'KeyL', shift: false, target: 'work',   status: 'Liked' },
    { code: 'KeyD', shift: false, target: 'work',   status: 'Disliked' },
    { code: 'KeyQ', shift: true,  target: 'artist', status: 'Queued' },
    { code: 'KeyF', shift: true,  target: 'artist', status: 'Watching' },
    { code: 'KeyS', shift: true,  target: 'artist', status: 'Seen' },
    { code: 'KeyN', shift: false, target: 'queue' },
];

export function handleHotkey(e: KeyboardEvent, platform: Platform) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.repeat) return;
    if (isTyping(e.target)) return;

    const binding = bindings.find((b) => b.code === e.code && b.shift === e.shiftKey);
    if (!binding) return;

    e.preventDefault();
    e.stopPropagation();
    if (binding.target === 'queue') {
        openNextQueued(platform);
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
    const key = (b.shift ? 'Shift+' : '') + b.code.replace('Key', '');
    if (b.target === 'queue') {
        return `${key} — next in queue`;
    }
    
    return `${key} — ${b.target} ${b.status}`;
}
import { currentArtist, getState, subscribe } from '@/utils/state';
import { undoMs } from '@/utils/settings';

// One step of undo for the panel (its buttons and hotkeys), offered for undoMs() (the settings) after the change: the undo bar
// above the panel and Ctrl+Z. Card buttons have their own undo; Pixiv's own buttons (facade) record none, since
// undoing would not undo the bookmark or follow on Pixiv.
//
// A removal is not sent at once: the panel shows it removed and DELETE goes out when the undo expires, when another
// change is offered, or when the panel moves to another work or artist. Undoing it just drops the pending DELETE,
// so the entry keeps its id, dates and the artist's note. If the page is closed first, nothing is removed.

export type UndoKind = 'work' | 'artist';

export interface UndoEntry {
    kind: UndoKind;
    externalId: string;
    text: string;
    revert: () => Promise<void>;
    // Set for a removal: sends the DELETE. Called once, when the entry is settled without being undone.
    commit?: () => Promise<void>;
}

let current: UndoEntry | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<(entry: UndoEntry | null) => void>();

export function onUndoChange(listener: (entry: UndoEntry | null) => void): () => void {
    listeners.add(listener);
    listener(current);
    return () => { listeners.delete(listener); };
}

export function currentUndo(): UndoEntry | null {
    return current;
}

export function offerUndo(entry: UndoEntry): void {
    settleUndo();
    current = entry;
    timer = setTimeout(settleUndo, undoMs());
    notify();
}

// The undo is no longer offered: a pending removal is sent now.
export function settleUndo(): void {
    const entry = take();
    if (entry?.commit) void entry.commit();
}

// A new change on the same work or artist while its removal is pending: drop the removal (it was never sent) and
// return it; the caller awaits its revert() to show the entry saved again, then changes it.
export function cancelPendingRemoval(kind: UndoKind, externalId: string): UndoEntry | null {
    if (!current?.commit || current.kind !== kind || current.externalId !== externalId) return null;
    return take();
}

export async function undoLast(): Promise<boolean> {
    const entry = take();
    if (!entry) return false;
    await entry.revert();
    return true;
}

function take(): UndoEntry | null {
    const entry = current;
    if (timer !== null) clearTimeout(timer);
    timer = null;
    current = null;
    if (entry) notify();
    return entry;
}

function notify() {
    listeners.forEach((listener) => listener(current));
}

// Undo applies to what the panel shows: once it shows another work or artist, or the user is signed out, settle.
subscribe((s) => {
    if (!current) return;
    const shown = current.kind === 'work' ? s.work?.externalId : currentArtist(s)?.artist.externalId;
    if (s.signedOut) take(); // a pending DELETE would fail now; the entry stays
    else if (shown !== current.externalId) settleUndo();
});

export function isUndoTarget(kind: UndoKind, externalId: string): boolean {
    const s = getState();
    const shown = kind === 'work' ? s.work?.externalId : currentArtist(s)?.artist.externalId;
    return shown === externalId;
}

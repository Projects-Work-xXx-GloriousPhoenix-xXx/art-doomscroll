import type { WorkPayload } from '@/utils/pixiv/api';
import type { Category } from '@/utils/messaging';
import type { ArtistStatus, Platform, WorkStatus } from '@/utils/types';

export type SaveState =
    | { kind: 'checking' }
    | { kind: 'idle' }
    | { kind: 'saving'; status: WorkStatus }
    | { kind: 'saved'; workId: string; status: WorkStatus }
    | { kind: 'error'; message: string }
    | { kind: 'removing' };

export type ArtistState =
    | { kind: 'checking' }
    | { kind: 'none' }
    | { kind: 'saving'; status: ArtistStatus }
    | { kind: 'saved'; artistId: string; status: ArtistStatus }
    | { kind: 'error'; message: string }
    | { kind: 'removing' };

export interface ArtistTarget {
    platform: Platform;
    artist: WorkPayload['artist'];
}

export interface QueueItem {
    externalId: string;
    url: string;
}

export type QueueState =
    | { kind: 'idle' }
    | { kind: 'loading' }
    | { kind: 'ready'; items: QueueItem[]; done: string[]; total: number }
    | { kind: 'error' };

// The part of the queue to go through: all of it, one category, or the works without any.
export type QueueFilter = { kind: 'all' } | { kind: 'none' } | { kind: 'category'; id: string; name: string };

export interface PageState {
    work: WorkPayload | null;
    profile: ArtistTarget | null;
    save: SaveState;
    artist: ArtistState;
    // The site does not show the open work or artist (utils/missing.ts): only what my library has of it.
    missing: boolean;
    signedOut: boolean;
    queue: QueueState;
    queueFilter: QueueFilter;
    // The open work's, once it is in my library; null: not known yet.
    categories: Category[] | null;
}

let state: PageState = {
    work: null,
    profile: null,
    save: { kind: 'idle' },
    artist: { kind: 'none' },
    missing: false,
    signedOut: false,
    queue: { kind: 'idle' },
    queueFilter: { kind: 'all' },
    categories: null,
};

const listeners = new Set<(s: PageState) => void>();

export function currentArtist(s: PageState): ArtistTarget | null {
    if (s.work) return { platform: s.work.platform, artist: s.work.artist };
    return s.profile;
}

export function getState(): PageState {
    return state;
}

export function setState(patch: Partial<PageState>) {
    // Another work or artist is a page that opened, unless the patch says otherwise.
    const missing = patch.missing ?? ('work' in patch || 'profile' in patch ? false : state.missing);
    // Another work, or this one is not in my library (any more).
    const categories = patch.categories !== undefined ? patch.categories
        : 'work' in patch || patch.save?.kind === 'idle' ? null : state.categories;
    state = { ...state, ...patch, missing, categories };
    listeners.forEach((listener) => listener(state));
}

export function subscribe(listener: (s: PageState) => void) {
    listeners.add(listener);
    listener(state); 
    return () => listeners.delete(listener);
}

export function isBusy(s: SaveState | ArtistState): boolean {
    return s.kind === 'checking' || s.kind === 'saving' || s.kind === 'removing';
}
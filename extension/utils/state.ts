import type { WorkPayload } from '@/utils/pixiv/api';
import type { ArtistStatus, WorkStatus } from '@/utils/types';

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

export interface PageState {
    work: WorkPayload | null;
    profile: ArtistTarget | null;
    save: SaveState;
    artist: ArtistState;
    signedOut: boolean;
    notice: string | null;
}

let state: PageState = { 
    work: null, 
    profile: null, 
    save: { kind: 'idle' }, 
    artist: { kind: 'none' }, 
    signedOut: false,
    notice: null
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
    state = { ...state, ...patch };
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
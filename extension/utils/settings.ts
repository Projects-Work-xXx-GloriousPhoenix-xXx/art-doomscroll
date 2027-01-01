import { storage } from 'wxt/utils/storage';
import type { Platform, WorkSort } from '@/utils/types';

// The extension's settings (the options page, entrypoints/options/): hotkeys, where they are off, the Later queue's
// order, how long Undo is offered and which buttons are linked with the sites'. Kept in this browser's extension storage; only what differs from the defaults
// is stored, so a new default reaches everyone who did not change it. Content scripts read them once and follow
// changes (watchSettings), so a page picks up a change without a reload. Signed in, the background keeps them with
// the account too (settings-sync.ts), so they follow it to another browser.

// The panel's actions a key can be set for (Ctrl+Z, Shift+← / → and ← / → in the queue stay fixed).
export const HOTKEY_ACTIONS = [
    { id: 'workLiked', label: 'Like the work' },
    { id: 'workDisliked', label: 'Dislike the work' },
    { id: 'workQueued', label: 'Work for later' },
    { id: 'artistWatching', label: 'Follow the artist' },
    { id: 'artistQueued', label: 'Artist for later' },
    { id: 'artistSeen', label: 'Artist seen' },
    { id: 'queueNext', label: 'Next in queue' },
    { id: 'queuePrevious', label: 'Previous in queue' },
] as const;

export type HotkeyAction = (typeof HOTKEY_ACTIONS)[number]['id'];

// A key and whether Shift is held: KeyboardEvent.code (the key's place, whatever the layout), KeyA–KeyZ or
// Digit0–Digit9.
export interface KeyCombo { code: string; shift: boolean }

export const UNDO_CHOICES = [5, 8, 15, 30] as const;

export interface Settings {
    keys: Record<HotkeyAction, KeyCombo>;
    // Platforms where the panel's hotkeys are off (their own keys stay theirs); Ctrl+Z still undoes there.
    hotkeysOff: Platform[];
    // The Later queue: oldest first (the order works were queued) or newest first.
    queueOrder: WorkSort;
    undoSeconds: number;
    // The sites' own buttons save to the library (each site's facade.ts): like, bookmark, favorite / follow, watch.
    // Off: such a click is the site's only, with no toast either.
    siteLikes: boolean;
    siteFollows: boolean;
    // The other way: Like in the extension also bookmarks the open work on Pixiv (syncBookmarks).
    pixivBookmark: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
    keys: {
        workLiked: { code: 'KeyL', shift: false },
        workDisliked: { code: 'KeyD', shift: false },
        workQueued: { code: 'KeyQ', shift: false },
        artistWatching: { code: 'KeyF', shift: true },
        artistQueued: { code: 'KeyQ', shift: true },
        artistSeen: { code: 'KeyS', shift: true },
        queueNext: { code: 'KeyN', shift: false },
        queuePrevious: { code: 'KeyN', shift: true },
    },
    hotkeysOff: [],
    queueOrder: 'Oldest',
    undoSeconds: 8,
    siteLikes: true,
    siteFollows: true,
    pixivBookmark: true,
};

// What is stored (and sent to the account): only what differs from the defaults.
export type StoredSettings = Partial<Omit<Settings, 'keys'>> & { keys?: Partial<Record<HotkeyAction, KeyCombo>> };

const settingsItem = storage.defineItem<StoredSettings>('local:settings', { fallback: {} });
// Set by a change made here, cleared once the account has it (settings-sync.ts): such a change is sent, not
// replaced by the account's copy.
export const settingsDirtyItem = storage.defineItem<boolean>('local:settingsDirty', { fallback: false });

export async function readStoredSettings(): Promise<StoredSettings> {
    return (await settingsItem.getValue().catch(() => null)) ?? {};
}

// The account's copy, from another browser (settings-sync.ts): not a change made here, so not sent back.
export async function writeStoredSettings(stored: StoredSettings): Promise<void> {
    await settingsItem.setValue(stored);
}

let current: Settings = DEFAULT_SETTINGS;
const listeners = new Set<(s: Settings) => void>();

// What is stored over the defaults; anything malformed falls back to its default.
function resolve(stored: StoredSettings | null | undefined): Settings {
    const s = stored ?? {};
    const keys = { ...DEFAULT_SETTINGS.keys };
    for (const { id } of HOTKEY_ACTIONS) {
        const k = s.keys?.[id];
        if (k && isAllowedKey(k.code)) keys[id] = { code: k.code, shift: !!k.shift };
    }
    return {
        keys,
        hotkeysOff: Array.isArray(s.hotkeysOff) ? s.hotkeysOff : DEFAULT_SETTINGS.hotkeysOff,
        queueOrder: s.queueOrder === 'Newest' ? 'Newest' : 'Oldest',
        undoSeconds: UNDO_CHOICES.includes(s.undoSeconds as (typeof UNDO_CHOICES)[number])
            ? s.undoSeconds! : DEFAULT_SETTINGS.undoSeconds,
        siteLikes: s.siteLikes !== false,
        siteFollows: s.siteFollows !== false,
        pixivBookmark: s.pixivBookmark !== false,
    };
}

export function getSettings(): Settings {
    return current;
}

// Read once at the start (content scripts, the options page); until then the defaults apply.
export async function loadSettings(): Promise<Settings> {
    current = resolve(await settingsItem.getValue().catch(() => ({})));
    listeners.forEach((l) => l(current));
    return current;
}

// Follows changes made on the options page (any tab): one storage watch however many listeners. Returns the unwatch
// function.
let unwatchStorage: (() => void) | null = null;

export function watchSettings(listener: (s: Settings) => void): () => void {
    listeners.add(listener);
    unwatchStorage ??= settingsItem.watch((stored) => {
        current = resolve(stored);
        listeners.forEach((l) => l(current));
    });
    return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && unwatchStorage) {
            unwatchStorage();
            unwatchStorage = null;
        }
    };
}

// Stores the settings, only what differs from the defaults.
export async function saveSettings(next: Settings): Promise<void> {
    const stored: StoredSettings = {};
    const keys: Partial<Record<HotkeyAction, KeyCombo>> = {};
    for (const { id } of HOTKEY_ACTIONS) {
        if (!sameKey(next.keys[id], DEFAULT_SETTINGS.keys[id])) keys[id] = next.keys[id];
    }
    if (Object.keys(keys).length) stored.keys = keys;
    if (next.hotkeysOff.length) stored.hotkeysOff = next.hotkeysOff;
    if (next.queueOrder !== DEFAULT_SETTINGS.queueOrder) stored.queueOrder = next.queueOrder;
    if (next.undoSeconds !== DEFAULT_SETTINGS.undoSeconds) stored.undoSeconds = next.undoSeconds;
    for (const id of ['siteLikes', 'siteFollows', 'pixivBookmark'] as const) {
        if (next[id] !== DEFAULT_SETTINGS[id]) stored[id] = next[id];
    }
    current = next;
    await settingsDirtyItem.setValue(true);
    await settingsItem.setValue(stored);
}

export function sameKey(a: KeyCombo, b: KeyCombo): boolean {
    return a.code === b.code && a.shift === b.shift;
}

// Letters and digits only: other keys (arrows, Enter, F-keys, …) belong to the page or the browser.
export function isAllowedKey(code: string): boolean {
    return /^(Key[A-Z]|Digit[0-9])$/.test(code);
}

// "L", "Shift+F", "7".
export function keyLabel(k: KeyCombo): string {
    return (k.shift ? 'Shift+' : '') + k.code.replace(/^Key|^Digit/, '');
}

export function undoMs(): number {
    return current.undoSeconds * 1000;
}

import { storage } from 'wxt/utils/storage';
import { apiFetch, getUser } from '@/utils/auth';
import { readStoredSettings, settingsDirtyItem, writeStoredSettings, type StoredSettings } from '@/utils/settings';

// The extension's settings with the account (GET / PUT /me/extension-settings), run by the background, so they
// follow the account to another browser. The last change wins:
// - a change made here (the options page sets settingsDirty) is sent; until the account has it, it is not replaced;
// - otherwise the account's copy replaces this browser's (open tabs follow it, as after a change on the options
//   page); an account with none yet gets this browser's, if it differs from the defaults.
// Read when the background starts (at most every PULL_EVERY_MS), at sign-in and when the options page opens.
// Signed out, nothing is sent and the settings stay in this browser.

const PULL_EVERY_MS = 10 * 60_000;
const pulledAtItem = storage.defineItem<number>('session:settingsPulledAt');

export async function syncSettings(force = false): Promise<void> {
    if (!(await getUser())) return;
    if (await settingsDirtyItem.getValue()) return pushSettings();
    if (!force) {
        const at = await pulledAtItem.getValue();
        if (at && Date.now() - at < PULL_EVERY_MS) return;
    }

    const res = await apiFetch('/me/extension-settings');
    const { settings } = (await res.json()) as { settings: StoredSettings | null };
    await pulledAtItem.setValue(Date.now());
    // A change made here while reading wins.
    if (await settingsDirtyItem.getValue()) return pushSettings();

    const local = await readStoredSettings();
    if (settings && typeof settings === 'object' && !Array.isArray(settings)) {
        if (!sameJson(settings, local)) await writeStoredSettings(settings);
    } else if (Object.keys(local).length > 0) {
        await pushSettings();
    }
}

export async function pushSettings(): Promise<void> {
    if (!(await getUser())) return;
    const stored = await readStoredSettings();
    await apiFetch('/me/extension-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: stored }),
    });
    // Changed again while sending: the next push sends that.
    if (sameJson(await readStoredSettings(), stored)) await settingsDirtyItem.setValue(false);
}

function sameJson(a: unknown, b: unknown): boolean {
    return JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
}

function sortKeys(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(sortKeys);
    if (value && typeof value === 'object')
        return Object.fromEntries(Object.keys(value).sort().map((k) => [k, sortKeys((value as Record<string, unknown>)[k])]));
    return value;
}

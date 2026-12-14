import { storage } from 'wxt/utils/storage';

// "A new version is out": the background asks GitHub for the latest release (at most every CHECK_EVERY_MS, when it
// starts), and a newer one shows a dot on the toolbar icon and a bar at the top of the popup (Download opens the
// release). × hides it until the next version. Only the request itself goes to GitHub, nothing of the user.
// Firefox also updates by itself (update_url in wxt.config.ts); the bar covers the day until it does.

const RELEASES_REPO = 'Projects-Work-xXx-GloriousPhoenix-xXx/art-doomscroll';
const LATEST_URL = `https://api.github.com/repos/${RELEASES_REPO}/releases/latest`;
const TAG_PREFIX = 'extension-v';
const CHECK_EVERY_MS = 12 * 60 * 60_000;

export interface AvailableUpdate {
    version: string;
    // The release page.
    url: string;
}

interface CheckState {
    checkedAt: number;
    latest: AvailableUpdate | null;
}

const checkItem = storage.defineItem<CheckState>('local:updateCheck');
const dismissedItem = storage.defineItem<string>('local:updateDismissed');

export function currentVersion(): string {
    return browser.runtime.getManifest().version;
}

// The background: check if it is time, then show or clear the dot.
export async function checkForUpdate(): Promise<void> {
    const state = await checkItem.getValue();
    if (!state || Date.now() - state.checkedAt >= CHECK_EVERY_MS) {
        try {
            const res = await fetch(LATEST_URL, { headers: { Accept: 'application/vnd.github+json' } });
            if (res.ok) {
                const release = (await res.json()) as { tag_name?: string; html_url?: string };
                const tag = release.tag_name ?? '';
                const latest = tag.startsWith(TAG_PREFIX) && release.html_url
                    ? { version: tag.slice(TAG_PREFIX.length), url: release.html_url }
                    : null;
                await checkItem.setValue({ checkedAt: Date.now(), latest });
            }
        } catch {
            // Offline or GitHub down: try again at the next start.
        }
    }
    await showBadge();
}

// What the popup shows: a newer version that was not dismissed, or null.
export async function availableUpdate(): Promise<AvailableUpdate | null> {
    const [state, dismissed] = await Promise.all([checkItem.getValue(), dismissedItem.getValue()]);
    const latest = state?.latest;
    if (!latest || !isNewer(latest.version, currentVersion()) || latest.version === dismissed) return null;
    return latest;
}

export async function dismissUpdate(version: string): Promise<void> {
    await dismissedItem.setValue(version);
    await showBadge();
}

async function showBadge(): Promise<void> {
    const update = await availableUpdate();
    await browser.action.setBadgeText({ text: update ? '↑' : '' });
    if (update) await browser.action.setBadgeBackgroundColor({ color: '#2563eb' });
}

// "0.16.0" > "0.15.2"; anything that is not x.y.z is never newer.
export function isNewer(a: string, b: string): boolean {
    const pa = a.split('.').map(Number);
    const pb = b.split('.').map(Number);
    if (pa.length !== 3 || pa.some(Number.isNaN)) return false;
    for (let i = 0; i < 3; i++) {
        const d = (pa[i] ?? 0) - (pb[i] ?? 0);
        if (d !== 0) return d > 0;
    }
    return false;
}

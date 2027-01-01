import { browser } from 'wxt/browser';

// Firefox lets the user (or an update that added a site) leave the extension without access to a site: its pages get
// no panel until the toolbar button is clicked there, each time. The popup asks for the missing access.
// Chrome grants the sites at install, and its API does not tell about content scripts' ones.

// The sites without access, as origin patterns ("*://www.pixiv.net/*"), from the manifest's content scripts.
export async function sitesWithoutAccess(): Promise<string[]> {
    if (!import.meta.env.FIREFOX) return [];
    const origins = new Set((browser.runtime.getManifest().content_scripts ?? []).flatMap((s) => s.matches ?? []));
    const missing = await Promise.all([...origins].map(async (origin) =>
        (await browser.permissions.contains({ origins: [origin] }).catch(() => true)) ? null : origin));
    return missing.filter((origin) => origin !== null);
}

// Firefox's own question; only from a click.
export function requestAccess(origins: string[]): Promise<boolean> {
    return browser.permissions.request({ origins });
}

// "*://www.pixiv.net/*" → "pixiv.net".
export function siteName(origin: string): string {
    return origin.replace(/^\*:\/\//, '').replace(/\/\*$/, '').replace(/^www\./, '');
}

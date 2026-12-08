// Links to the art-doomscroll site (WXT_SITE_URL). The site has its own session (a cookie on its domain); pages
// opened through the background's openSite message get the extension's session handed over (a one-time code),
// so the site is signed in as the same user without its sign-in page.
const SITE_URL = import.meta.env.WXT_SITE_URL.replace(/\/+$/, '');

export function siteUrl(path: string, params: Record<string, string> = {}): string {
    const url = new URL(path, `${SITE_URL}/`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return url.toString();
}

// Only site pages are opened with the handoff code (the background checks every openSite request).
export function isSiteUrl(url: string): boolean {
    return url.startsWith(`${SITE_URL}/`);
}

export const libraryUrl = () => siteUrl('library');
export const artistWorksUrl = (artistId: string) => siteUrl('library', { artist: artistId });

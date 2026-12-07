// Links to the art-doomscroll site (WXT_SITE_URL). The site has its own sign-in (a cookie on its domain),
// separate from the extension's: opening it may show its sign-in page first.
const SITE_URL = import.meta.env.WXT_SITE_URL.replace(/\/+$/, '');

export function siteUrl(path: string, params: Record<string, string> = {}): string {
    const url = new URL(path, `${SITE_URL}/`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return url.toString();
}

export const libraryUrl = () => siteUrl('library');
export const artistWorksUrl = (artistId: string) => siteUrl('library', { artist: artistId });

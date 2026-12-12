// x.com page URLs (docs/x-dependencies.md, "URLs").

const HANDLE = '[A-Za-z0-9_]{1,15}';

// /<handle>/status/<id>, also its /photo/<n>, /video/<n>, /analytics; /i/status/<id> and /i/web/status/<id>.
const STATUS_RE = new RegExp(`^/(?:${HANDLE}|i(?:/web)?)/status/(\\d+)`);
// /<handle> and its tabs.
const PROFILE_RE = new RegExp(
    `^/(${HANDLE})(?:/(?:media|with_replies|reposts|highlights|articles|likes|superfollows|affiliates))?/?$`);

// Top-level paths that look like a handle but are X's own pages.
const RESERVED = new Set([
    'home', 'explore', 'notifications', 'messages', 'search', 'settings', 'compose', 'i', 'login', 'logout',
    'signup', 'tos', 'privacy', 'jobs', 'premium', 'account', 'hashtag', 'intent', 'share', 'download',
    'bookmarks', 'lists', 'communities', 'topics', 'verified', 'grok', 'jf', 'about', 'help', 'rules',
]);

export function getStatusId(url: string): string | null {
    return new URL(url).pathname.match(STATUS_RE)?.[1] ?? null;
}

// The profile's handle, lower case (X handles are case-insensitive), or null if not a profile page.
export function getProfileHandle(url: string): string | null {
    const handle = new URL(url).pathname.match(PROFILE_RE)?.[1]?.toLowerCase();
    if (!handle || RESERVED.has(handle)) return null;
    return handle;
}

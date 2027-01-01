import type { MediaType } from '../types';
import { isoDate, tagNames, type WorkPayload } from '../pixiv/api';

// DeviantArt (docs/deviantart-dependencies.md): no JSON a page can read without its CSRF token, but every page
// carries its data in a script, `window.__INITIAL_STATE__ = JSON.parse("…")`, with the deviations and users it shows
// in `@@entities`. The content script reads it from the open page, or from the page fetched again (same-origin,
// with the user's session, so mature works the user may see are there too) after DeviantArt's app moved to another
// page without loading it. A work is a deviation, by its numeric id; the artist is its author, by the numeric
// user id (a username can change).

export const ORIGIN = 'https://www.deviantart.com';

interface MediaKind {
    t: string;
    c?: string;
    w?: number;
    h?: number;
}

export interface DeviantArtDeviation {
    deviationId: number;
    title?: string;
    url?: string;
    type?: string;
    filetype?: string;
    isVideo?: boolean;
    publishedTime?: string;
    author: number;
    media?: { baseUri?: string; prettyName?: string; token?: string[]; types?: MediaKind[] };
}

export interface DeviantArtUser {
    userId: number;
    username: string;
    usericon?: string;
    isGroup?: boolean;
}

export interface Entities {
    deviation?: Record<string, DeviantArtDeviation>;
    // More of a deviation, only on its own page.
    deviationExtended?: Record<string, { tags?: { name?: string }[] }>;
    user?: Record<string, DeviantArtUser>;
}

// First path segments that are DeviantArt's own pages, not a user's profile.
const NOT_PROFILES = new Set([
    'about', 'art', 'core-membership', 'daily-deviations', 'dailychallenges', 'deviation', 'deviations', 'developers',
    'dreamup', 'groups', 'join', 'journal', 'morelikethis', 'notifications', 'popular', 'search', 'settings', 'shop',
    'stash', 'studio', 'submit', 'tag', 'team', 'topic', 'users', 'watch', 'notes', 'messages', 'checkout', 'badges',
    'status-updates', 'posts', 'tos', 'login', 'logout',
]);

// A deviation: /<user>/art/<Title-words>-<id> (the title part may be empty).
export function getDeviationId(url: string): string | null {
    const match = new URL(url).pathname.match(/^\/[A-Za-z0-9-]+\/art\/(?:[^/]*-)?(\d+)\/?$/);
    return match?.[1] ?? null;
}

// A user's profile (/name and its tabs: /name/gallery, /name/favourites/…, /name/about): the username, else null.
export function getProfileUsername(url: string): string | null {
    const [, first = '', second] = new URL(url).pathname.split('/');
    if (!/^[A-Za-z0-9-]{2,}$/.test(first) || NOT_PROFILES.has(first.toLowerCase())) return null;
    // /name/art/… is a deviation.
    if (second === 'art') return null;
    return first;
}

export async function fetchWork(id: string, url: string): Promise<WorkPayload> {
    const entities = await entitiesFor(url, (e) => !!e.deviation?.[id]);
    const deviation = entities.deviation?.[id];
    if (!deviation) throw new Error(`DeviantArt: no deviation ${id}`);
    const author = entities.user?.[String(deviation.author)];
    if (!author) throw new Error(`DeviantArt: no author for ${id}`);
    // An untagged one has no list there.
    const extended = entities.deviationExtended?.[id];
    return { ...deviationToWork(deviation, author), tags: extended && (tagNames(extended.tags?.map((t) => t.name)) ?? []) };
}

export function deviationToWork(deviation: DeviantArtDeviation, author: DeviantArtUser): WorkPayload {
    return {
        platform: 'DeviantArt',
        externalId: String(deviation.deviationId),
        url: deviation.url ?? `${ORIGIN}/${author.username.toLowerCase()}/art/${deviation.deviationId}`,
        title: deviation.title?.trim() || undefined,
        thumbnailUrl: thumbnailOf(deviation.media),
        mediaType: mediaTypeOf(deviation),
        publishedAt: isoDate(colonOffset(deviation.publishedTime)),
        artist: userToArtist(author),
    };
}

// The profile page's user; null if there is none (a page of DeviantArt's own that looked like a profile, a group).
export async function fetchArtist(username: string, url: string): Promise<WorkPayload['artist'] | null> {
    const lower = username.toLowerCase();
    const match = (e: Entities) =>
        Object.values(e.user ?? {}).find((u) => u.username.toLowerCase() === lower && !u.isGroup);
    try {
        const user = match(await entitiesFor(url, (e) => !!match(e)));
        return user ? userToArtist(user) : null;
    } catch {
        return null;
    }
}

export function userToArtist(user: DeviantArtUser): WorkPayload['artist'] {
    return {
        externalId: String(user.userId),
        profileUrl: `${ORIGIN}/${user.username.toLowerCase()}`,
        handle: user.username,
        // DeviantArt has no display name apart from the username.
        displayName: user.username,
        avatarUrl: user.usericon || undefined,
    };
}

// The open page's entities if they hold what is needed (the first page loaded), else the page fetched again.
async function entitiesFor(url: string, has: (e: Entities) => boolean): Promise<Entities> {
    if (sameUrl(url, location.href)) {
        const own = readEntities(document);
        if (own && has(own)) return own;
    }
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(`DeviantArt: ${res.status}`);
    const fetched = parseEntities(await res.text());
    if (!fetched) throw new Error('DeviantArt: no page state');
    return fetched;
}

function sameUrl(a: string, b: string): boolean {
    const [x, y] = [new URL(a), new URL(b)];
    return x.origin === y.origin && x.pathname === y.pathname;
}

function readEntities(doc: Document): Entities | null {
    return (readPageState(doc)?.['@@entities'] as Entities | undefined) ?? null;
}

const STATE_KEY = '__INITIAL_STATE__ = JSON.parse(';

export function parseEntities(html: string): Entities | null {
    return (parseState(html)?.['@@entities'] as Entities | undefined) ?? null;
}

// The whole state (Import from DeviantArt also reads its session and streams). It is a JavaScript string literal
// holding JSON: cut it out up to its closing quote, turn the escapes JSON lacks (\' and \xNN) into JSON ones, then
// parse twice (the literal, then the JSON in it).
export function parseState(html: string): Record<string, unknown> | null {
    const start = html.indexOf(STATE_KEY);
    if (start === -1) return null;
    const open = start + STATE_KEY.length;
    if (html[open] !== '"') return null;
    let i = open + 1;
    while (i < html.length && html[i] !== '"') i += html[i] === '\\' ? 2 : 1;
    const literal = html.slice(open, i + 1).replace(/\\'/g, "'").replace(/\\x([0-9a-fA-F]{2})/g, '\\u00$1');
    try {
        return JSON.parse(JSON.parse(literal) as string) as Record<string, unknown>;
    } catch {
        return null;
    }
}

// The open page's state (its first load: the session in it is current).
export function readPageState(doc: Document = document): Record<string, unknown> | null {
    for (const script of doc.scripts) {
        const text = script.textContent ?? '';
        if (text.includes(STATE_KEY)) return parseState(text);
    }
    return null;
}

// The whole picture about 400 px wide: the "fit" sizes keep it uncut (the "fill" and "crop" ones cut it to a box),
// which the duplicate check needs too. The token in the link is what lets anyone load it; it does not expire.
// No sizes (a small original): the file itself.
const THUMB_SIZES = ['414W', '375W', '300W', '150'];

function thumbnailOf(media: DeviantArtDeviation['media']): string | undefined {
    if (!media?.baseUri) return undefined;
    const kind = THUMB_SIZES.map((t) => media.types?.find((k) => k.t === t && k.c)).find((k) => k);
    const path = kind?.c ? kind.c.replace('<prettyName>', media.prettyName ?? '') : '';
    const token = media.token?.[0];
    return media.baseUri + path + (token ? `?token=${token}` : '');
}

function mediaTypeOf(deviation: DeviantArtDeviation): MediaType {
    if (deviation.isVideo || deviation.type === 'film') return 'Video';
    return deviation.filetype === 'gif' ? 'Animation' : 'Image';
}

// "2026-09-10T16:28:32-0700": Firefox reads the offset only as -07:00.
function colonOffset(time: string | undefined): string | undefined {
    return time?.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
}

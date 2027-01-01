import {
    deviationToWork, parseState, readPageState, userToArtist, type DeviantArtUser, type Entities,
} from '@/utils/deviantart/api';
import type { WorkPayload } from '@/utils/pixiv/api';

// Import from DeviantArt (components/deviantart-import/): my favourites and the artists I watch, newest first. See
// docs/deviantart-dependencies.md.
//
// - Favourites: my favourites pages (/<me>/favourites/all?page=N), each read like any DeviantArt page (its state
//   script); no token needed. A page is a whole page (about 1 MB) for 10–24 favourites.
// - Watched artists: DeviantArt's own JSON for "my watched deviants" (GET /_puppy/dashared/user/friends), with the page's
//   CSRF token and session, as DeviantArt's app asks it. The token stays in this tab: it is never logged, stored or
//   sent anywhere else. Read only.

const PAUSE_MS = 300;
const RETRIES = 4;
const WATCHING_PAGE = 24;
// DeviantArt's app sends its API version with every /_puppy request (da_minor_version).
const DA_MINOR_VERSION = '20230710';
// The favourites stream in a favourites page's state (the "All" folder).
const FAVOURITES_STREAM = 'folder-deviations-collection--1';

export interface DeviantArtMe {
    username: string;
    favourites: number;
    watching: number;
    // In memory only, for the watched list.
    csrfToken: string;
}

interface Session {
    isLoggedIn?: boolean;
    csrfToken?: string;
    user?: { username?: string };
}

interface Stream { items?: (number | string)[]; hasMore?: boolean }

// The signed-in account from this page's session, or null when signed out. The counts from my About page.
export async function fetchMe(signal: AbortSignal): Promise<DeviantArtMe | null> {
    const session = readPageState()?.['@@publicSession'] as Session | undefined;
    const username = session?.user?.username;
    if (!session?.isLoggedIn || !username || !session.csrfToken) return null;
    const about = parseState(await getText(`/${encodeURIComponent(username)}/about`, signal));
    const stats = (about?.profileOwner as { stats?: { favourites?: number; watching?: number } } | undefined)?.stats;
    return {
        username,
        favourites: stats?.favourites ?? 0,
        watching: stats?.watching ?? 0,
        csrfToken: session.csrfToken,
    };
}

export async function readFavourites(me: DeviantArtMe, signal: AbortSignal,
    onProgress: (read: number, total: number) => void): Promise<WorkPayload[]> {
    const works = new Map<string, WorkPayload>();
    for (let page = 1; ; page++) {
        const state = parseState(await getText(`/${encodeURIComponent(me.username)}/favourites/all?page=${page}`, signal));
        const stream = (state?.['@@streams'] as Record<string, Stream> | undefined)?.[FAVOURITES_STREAM];
        const entities = (state?.['@@entities'] ?? {}) as Entities;
        const items = stream?.items ?? [];
        for (const id of items) {
            const deviation = entities.deviation?.[String(id)];
            const author = deviation && entities.user?.[String(deviation.author)];
            if (deviation && author) works.set(String(deviation.deviationId), deviationToWork(deviation, author));
        }
        const total = Math.max(me.favourites, works.size);
        onProgress(works.size, total);
        if (items.length === 0 || !stream?.hasMore) break;
        await sleep(PAUSE_MS, signal);
    }
    return [...works.values()];
}

// An entry of the watched list: a user, or an object holding one in `user` (DeviantArt's app normalizes either).
type FriendEntry = DeviantArtUser | { user?: DeviantArtUser };

export async function readWatching(me: DeviantArtMe, signal: AbortSignal,
    onProgress: (read: number, total: number) => void): Promise<WorkPayload['artist'][]> {
    const artists = new Map<string, WorkPayload['artist']>();
    for (let offset = 0; ; offset += WATCHING_PAGE) {
        const params = new URLSearchParams({
            user_type: 'deviant',
            offset: String(offset),
            limit: String(WATCHING_PAGE),
            da_minor_version: DA_MINOR_VERSION,
            csrf_token: me.csrfToken,
        });
        const page = await getJson<{ results?: FriendEntry[]; hasMore?: boolean }>(`/_puppy/dashared/user/friends?${params}`, signal);
        const results = page.results ?? [];
        for (const entry of results) {
            const user = 'userId' in entry ? entry : entry.user;
            if (user?.userId && user.username && !user.isGroup) artists.set(String(user.userId), userToArtist(user));
        }
        if (offset === 0 && results.length > 0 && artists.size === 0) {
            // An answer of another shape: its keys only, for docs/deviantart-dependencies.md triage.
            console.warn('[art-doomscroll] DeviantArt import: unknown watched entry; keys:', Object.keys(results[0]!));
        }
        onProgress(artists.size, Math.max(me.watching, artists.size));
        if (results.length === 0 || !page.hasMore) break;
        await sleep(PAUSE_MS, signal);
    }
    return [...artists.values()];
}

// The file for POST /me/import, in the export format (docs/api.md): favourites → Liked works, watched users →
// Watching artists. No dates of the favourite or watch: addedAt goes down from now in list order (newest first).
export function buildDeviantArtImportFile(liked: WorkPayload[], watched: WorkPayload['artist'][], now = Date.now()) {
    const works = liked.map((w, i) => ({
        platform: 'DeviantArt',
        externalId: w.externalId,
        url: w.url,
        title: w.title,
        thumbnailUrl: w.thumbnailUrl,
        mediaType: w.mediaType,
        publishedAt: w.publishedAt,
        tags: w.tags,
        status: 'Liked',
        addedAt: new Date(now - i).toISOString(),
        artist: w.artist,
    }));
    const artists = watched.map((a, i) => ({
        displayName: a.displayName ?? a.handle ?? a.externalId,
        status: 'Watching',
        addedAt: new Date(now - i).toISOString(),
        profiles: [{ platform: 'DeviantArt', ...a }],
    }));
    return { version: 1, works, artists };
}

// Retries network errors, 429 and 5xx with a growing pause.
async function request(url: string, signal: AbortSignal, accept: string): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
        try {
            const res = await fetch(url, { credentials: 'same-origin', signal, headers: { Accept: accept } });
            if ((res.status === 429 || res.status >= 500) && attempt < RETRIES) {
                await sleep(2000 * (attempt + 1), signal);
                continue;
            }
            // The path only: the query may hold the CSRF token.
            if (!res.ok) throw new Error(`DeviantArt answered ${res.status} (${new URL(url, location.origin).pathname})`);
            return res;
        } catch (e) {
            if (signal.aborted || attempt >= RETRIES || !(e instanceof TypeError)) throw e;
            await sleep(2000 * (attempt + 1), signal);
        }
    }
}

async function getText(url: string, signal: AbortSignal): Promise<string> {
    return (await request(url, signal, 'text/html')).text();
}

async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
    return (await (await request(url, signal, 'application/json')).json()) as T;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, ms);
        signal.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(signal.reason);
        }, { once: true });
    });
}

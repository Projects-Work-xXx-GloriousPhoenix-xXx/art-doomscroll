import { postToWork, type DanbooruPost } from '@/utils/danbooru/api';
import type { WorkPayload } from '@/utils/pixiv/api';

// Import from Danbooru (components/danbooru-import/): my favorites, read through Danbooru's JSON API with the page's
// own session, newest favorite first (ordfav). See docs/danbooru-dependencies.md.

const PAGE_SIZE = 200;
// Danbooru allows about 10 reads a second; a page every 300 ms stays well under it.
const PAUSE_MS = 300;
const RETRIES = 4;

export interface DanbooruProfile {
    name: string;
    favorites: number;
}

// The signed-in account, or null when signed out (Danbooru then sends its login page, not JSON).
export async function fetchProfile(signal: AbortSignal): Promise<DanbooruProfile | null> {
    const res = await fetch('/profile.json', { credentials: 'same-origin', signal, headers: { Accept: 'application/json' } });
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return null;
    const json = await res.json() as { id?: number; name?: string; favorite_count?: number };
    if (!json.id || !json.name) return null;
    return { name: json.name, favorites: json.favorite_count ?? 0 };
}

// Posts Danbooru does not show me (deleted with no file, hidden by its filters) are counted as skipped.
export async function readFavorites(name: string, total: number, signal: AbortSignal,
    onProgress: (read: number, total: number) => void): Promise<{ works: WorkPayload[]; skipped: number }> {
    const works = new Map<string, WorkPayload>();
    let seen = 0;
    for (let page = 1; ; page++) {
        const posts = await getJson<DanbooruPost[]>(
            `/posts.json?tags=${encodeURIComponent(`ordfav:${name}`)}&limit=${PAGE_SIZE}&page=${page}`, signal);
        for (const post of posts) {
            const work = postToWork(post);
            if (work.thumbnailUrl) works.set(work.externalId, work);
        }
        seen += posts.length;
        onProgress(Math.min(seen, total), Math.max(total, seen));
        if (posts.length < PAGE_SIZE) break;
        await sleep(PAUSE_MS, signal);
    }
    return { works: [...works.values()], skipped: Math.max(0, total - works.size) };
}

// The file for POST /me/import, in the export format (docs/api.md): favorites → Liked works. Danbooru's list has no
// dates I can read; addedAt goes down from now in list order (newest favorite first), so the Library keeps it.
export function buildDanbooruImportFile(favorites: WorkPayload[], now = Date.now()) {
    const works = favorites.map((w, i) => ({
        platform: 'Danbooru',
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
    return { version: 1, works, artists: [] };
}

// Retries network errors, 429 and 5xx with a growing pause.
async function getJson<T>(url: string, signal: AbortSignal): Promise<T> {
    for (let attempt = 0; ; attempt++) {
        try {
            const res = await fetch(url, { credentials: 'same-origin', signal, headers: { Accept: 'application/json' } });
            if ((res.status === 429 || res.status >= 500) && attempt < RETRIES) {
                await sleep(2000 * (attempt + 1), signal);
                continue;
            }
            if (!res.ok) throw new Error(`Danbooru answered ${res.status}`);
            return await res.json() as T;
        } catch (e) {
            if (signal.aborted || attempt >= RETRIES || !(e instanceof TypeError)) throw e;
            await sleep(2000 * (attempt + 1), signal);
        }
    }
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

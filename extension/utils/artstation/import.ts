import { projectUrl, userToArtist, type ArtStationUser } from '@/utils/artstation/api';
import { isoDate, type WorkPayload } from '@/utils/pixiv/api';

// Import from ArtStation (components/artstation-import/): my likes and the artists I follow, read from the JSON
// ArtStation's own profile tabs load, with the page's session, newest first. See docs/artstation-dependencies.md.

// Pages of 50 likes and 20 followed users (ArtStation's own sizes; per_page is ignored).
const PAUSE_MS = 300;
const RETRIES = 4;

export interface ArtStationMe {
    username: string;
    likes: number;
    following: number;
}

// A liked project as the likes list gives it: no asset list, a square cover.
interface LikedProject {
    hash_id: string;
    title?: string;
    published_at?: string | null;
    created_at?: string | null;
    icons?: { video?: boolean; video_clip?: boolean };
    cover?: { small_square_url?: string; thumb_url?: string } | null;
    user: ArtStationUser;
}

interface Page<T> { data: T[]; total_count: number }

// The signed-in account from /api/v2/auth/user_data.json (what ArtStation's own app asks), or null when signed
// out: then that answer has no user. The counts from the first page of each list.
export async function fetchMe(signal: AbortSignal): Promise<ArtStationMe | null> {
    const data = await getJson<Record<string, unknown>>('/api/v2/auth/user_data.json', signal);
    const username = usernameOf(data);
    if (!username) {
        // Its keys only (it also holds a CSRF token), for docs/artstation-dependencies.md triage.
        console.warn('[art-doomscroll] ArtStation import: no user in user_data.json; keys:', Object.keys(data));
        return null;
    }
    const base = `/users/${encodeURIComponent(username)}`;
    const [likes, following] = await Promise.all([
        getJson<Page<unknown>>(`${base}/likes.json?page=1`, signal),
        getJson<Page<unknown>>(`${base}/following.json?page=1`, signal),
    ]);
    return { username, likes: likes.total_count ?? 0, following: following.total_count ?? 0 };
}

// The username wherever user_data puts it: at the top, or in a user / current_user object.
function usernameOf(data: Record<string, unknown>): string | null {
    for (const candidate of [data, data.user, data.current_user, data.currentUser]) {
        if (candidate && typeof candidate === 'object') {
            const name = (candidate as { username?: unknown }).username;
            if (typeof name === 'string' && name) return name;
        }
    }
    return null;
}

export async function readLikes(username: string, total: number, signal: AbortSignal,
    onProgress: (read: number, total: number) => void): Promise<WorkPayload[]> {
    const works = new Map<string, WorkPayload>();
    await readPages<LikedProject>(`/users/${encodeURIComponent(username)}/likes.json`, total, signal, onProgress,
        (project) => {
            const work = likedToWork(project);
            if (work.thumbnailUrl) works.set(work.externalId, work);
        });
    return [...works.values()];
}

export async function readFollowing(username: string, total: number, signal: AbortSignal,
    onProgress: (read: number, total: number) => void): Promise<WorkPayload['artist'][]> {
    const artists = new Map<string, WorkPayload['artist']>();
    await readPages<ArtStationUser>(`/users/${encodeURIComponent(username)}/following.json`, total, signal, onProgress,
        (user) => { artists.set(String(user.id), userToArtist(user)); });
    return [...artists.values()];
}

// The cover as the likes list has it: square crops only (small_square, about 400px), on the covers path, which
// the proxy can load.
function likedToWork(project: LikedProject): WorkPayload {
    return {
        platform: 'ArtStation',
        externalId: project.hash_id,
        url: projectUrl(project.hash_id),
        title: project.title?.trim() || undefined,
        thumbnailUrl: project.cover?.small_square_url ?? project.cover?.thumb_url ?? undefined,
        mediaType: project.icons?.video || project.icons?.video_clip ? 'Video' : 'Image',
        publishedAt: isoDate(project.published_at ?? project.created_at ?? undefined),
        artist: userToArtist(project.user),
    };
}

// Page by page until an empty or short page, or the total.
async function readPages<T>(path: string, total: number, signal: AbortSignal,
    onProgress: (read: number, total: number) => void, take: (item: T) => void): Promise<void> {
    let seen = 0;
    for (let page = 1; ; page++) {
        const { data } = await getJson<Page<T>>(`${path}?page=${page}`, signal);
        data.forEach(take);
        seen += data.length;
        onProgress(Math.min(seen, Math.max(total, seen)), Math.max(total, seen));
        if (data.length === 0 || seen >= total) break;
        await sleep(PAUSE_MS, signal);
    }
}

// The file for POST /me/import, in the export format (docs/api.md): likes → Liked works, followed users → Watching
// artists. The lists have no dates of the like or follow: addedAt goes down from now in list order (newest first).
export function buildArtStationImportFile(liked: WorkPayload[], followed: WorkPayload['artist'][], now = Date.now()) {
    const works = liked.map((w, i) => ({
        platform: 'ArtStation',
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
    const artists = followed.map((a, i) => ({
        displayName: a.displayName ?? a.handle ?? a.externalId,
        status: 'Watching',
        addedAt: new Date(now - i).toISOString(),
        profiles: [{ platform: 'ArtStation', ...a }],
    }));
    return { version: 1, works, artists };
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
            if (!res.ok) throw new Error(`ArtStation answered ${res.status}`);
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

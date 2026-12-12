// Reads my Pixiv bookmarks and followed artists for "Import from Pixiv" (components/pixiv-import). Runs in the
// content script on pixiv.net: these ajax endpoints answer only with the user's Pixiv session (same-origin cookies).
// See docs/pixiv-dependencies.md for the fields used.

import type { MediaType } from '@/utils/types';
import { pixivMediaType } from '@/utils/pixiv/api';

const PAGE_SIZE = 100;
// Between requests, so a long import does not look like flooding: 7 000 bookmarks are ~70 requests, ~30 s.
const DELAY_MS = 300;
const RETRIES = 3;

export type Rest = 'show' | 'hide'; // public / private

interface PixivBookmarkWork {
    id: string | number;
    title: string;
    url: string;
    userId: string | number;
    userName: string;
    pixivId?: string;
    profileImageUrl?: string;
    isMasked?: boolean;
    bookmarkData?: { id: string; private: boolean } | null;
    illustType?: number; // 2: ugoira
}

interface PixivFollowedUser {
    userId: string;
    userName: string;
    pixivId?: string;
    profileImageUrl?: string;
}

export interface BookmarkedWork {
    externalId: string;
    title: string;
    thumbnailUrl: string | null;
    mediaType: MediaType;
    bookmarkId: number;
    artist: Profile;
}

export interface Profile {
    externalId: string;
    handle: string | null;
    displayName: string;
    avatarUrl: string | null;
}

export interface PixivTotals {
    userId: string;
    publicBookmarks: number;
    privateBookmarks: number;
    following: number;
}

// The signed-in Pixiv user's id: Pixiv's ajax responses carry it in the x-userid header (null when signed out).
export async function fetchMyUserId(): Promise<string | null> {
    const res = await fetch('/ajax/user/extra', { credentials: 'same-origin' });
    return res.headers.get('x-userid');
}

export async function fetchTotals(signal: AbortSignal): Promise<PixivTotals | null> {
    const userId = await fetchMyUserId();
    if (!userId) return null;
    const [pub, priv, following] = await Promise.all([
        getBody<{ total: number }>(bookmarksUrl(userId, 'show', 0, 1), signal),
        getBody<{ total: number }>(bookmarksUrl(userId, 'hide', 0, 1), signal),
        getBody<{ total: number }>(followingUrl(userId, 0, 1), signal),
    ]);
    return { userId, publicBookmarks: pub.total, privateBookmarks: priv.total, following: following.total };
}

// Deleted and hidden works stay in the list with no author: they are counted in `skipped`, not returned.
export async function readBookmarks(userId: string, rest: Rest, signal: AbortSignal,
    onProgress: (read: number, total: number) => void): Promise<{ works: BookmarkedWork[]; skipped: number }> {
    const works = new Map<string, BookmarkedWork>();
    let skipped = 0;
    let total = 0;
    for (let offset = 0; offset === 0 || offset < total; offset += PAGE_SIZE) {
        if (offset > 0) await sleep(DELAY_MS, signal);
        const body = await getBody<{ works: PixivBookmarkWork[]; total: number }>(
            bookmarksUrl(userId, rest, offset, PAGE_SIZE), signal);
        total = body.total;
        for (const w of body.works) {
            const artistId = String(w.userId ?? '');
            if (!artistId || artistId === '0' || w.isMasked) {
                skipped++;
                continue;
            }
            works.set(String(w.id), {
                externalId: String(w.id),
                title: w.title,
                thumbnailUrl: thumbnail(w.url),
                mediaType: pixivMediaType(w.illustType),
                bookmarkId: Number(w.bookmarkData?.id ?? 0),
                artist: {
                    externalId: artistId,
                    handle: w.pixivId || null,
                    displayName: w.userName,
                    avatarUrl: w.profileImageUrl || null,
                },
            });
        }
        onProgress(Math.min(offset + PAGE_SIZE, total), total);
        if (body.works.length === 0) break;
    }
    return { works: [...works.values()], skipped };
}

export async function readFollowing(userId: string, signal: AbortSignal,
    onProgress: (read: number, total: number) => void): Promise<Profile[]> {
    const users = new Map<string, Profile>();
    let total = 0;
    // Pixiv may return a few less than asked for (blocked or deleted users): step by the page size, not by the
    // count returned, and drop duplicates.
    for (let offset = 0; offset === 0 || offset < total; offset += PAGE_SIZE) {
        if (offset > 0) await sleep(DELAY_MS, signal);
        const body = await getBody<{ users: PixivFollowedUser[]; total: number }>(
            followingUrl(userId, offset, PAGE_SIZE), signal);
        total = body.total;
        for (const u of body.users) {
            users.set(u.userId, {
                externalId: u.userId,
                handle: u.pixivId || null,
                displayName: u.userName,
                avatarUrl: u.profileImageUrl || null,
            });
        }
        onProgress(Math.min(offset + PAGE_SIZE, total), total);
        if (body.users.length === 0) break;
    }
    return [...users.values()];
}

// The bookmark list has square 250px crops; the extension saves the 540px "master" thumbnail of the same image.
function thumbnail(url: string | undefined): string | null {
    if (!url) return null;
    if (!url.includes('/c/250x250_80_a2/')) return url;
    return url.replace('/c/250x250_80_a2/', '/c/540x540_70/').replace(/_square1200\.jpg$/, '_master1200.jpg');
}

function bookmarksUrl(userId: string, rest: Rest, offset: number, limit: number): string {
    return `/ajax/user/${userId}/illusts/bookmarks?tag=&offset=${offset}&limit=${limit}&rest=${rest}`;
}

function followingUrl(userId: string, offset: number, limit: number): string {
    return `/ajax/user/${userId}/following?offset=${offset}&limit=${limit}&rest=show`;
}

// Pixiv's ajax envelope: { error, message, body }. Retries network errors, 429 and 5xx with a growing pause.
async function getBody<T>(url: string, signal: AbortSignal): Promise<T> {
    for (let attempt = 0; ; attempt++) {
        try {
            const res = await fetch(url, { credentials: 'same-origin', signal });
            if ((res.status === 429 || res.status >= 500) && attempt < RETRIES) {
                await sleep(2000 * (attempt + 1), signal);
                continue;
            }
            const json = await res.json() as { error: boolean; message: string; body: T };
            if (!res.ok || json.error) throw new Error(`Pixiv answered ${res.status}: ${json.message || 'error'}`);
            return json.body;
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

// The file for POST /me/import, in the export format (docs/api.md): bookmarks → Liked works, followed artists →
// Watching. Pixiv's lists have no dates; addedAt goes down from now in list order (newest bookmark first, by
// bookmark id across public and private), so the Library keeps Pixiv's order.
export function buildImportFile(bookmarked: BookmarkedWork[], followed: Profile[], now = Date.now()) {
    const works = [...bookmarked]
        .sort((a, b) => b.bookmarkId - a.bookmarkId)
        .map((w, i) => ({
            platform: 'Pixiv',
            externalId: w.externalId,
            url: `https://www.pixiv.net/artworks/${w.externalId}`,
            title: w.title,
            thumbnailUrl: w.thumbnailUrl,
            mediaType: w.mediaType,
            status: 'Liked',
            addedAt: new Date(now - i).toISOString(),
            artist: profile(w.artist),
        }));
    const artists = followed.map((a, i) => ({
        displayName: a.displayName,
        status: 'Watching',
        addedAt: new Date(now - i).toISOString(),
        profiles: [{ platform: 'Pixiv', ...profile(a) }],
    }));
    return { version: 1, works, artists };
}

function profile(p: Profile) {
    return {
        externalId: p.externalId,
        profileUrl: `https://www.pixiv.net/users/${p.externalId}`,
        handle: p.handle,
        displayName: p.displayName,
        avatarUrl: p.avatarUrl,
    };
}

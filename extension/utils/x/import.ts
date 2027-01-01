// Import from X: reading my likes, bookmarks and followed accounts from x.com itself. X has no API for it the
// extension can use, so the lists are scrolled through in the page and read as they render: posts from the
// bridge's data-ad-post (utils/x/api.ts), accounts from their rows. See docs/x-dependencies.md, Import from X.
import type { WorkPayload } from '@/utils/pixiv/api';
import { ARTICLE_SELECTOR, readPost } from '@/utils/x/api';
import { artistFromBox } from '@/utils/x/facade';
import { ME_ATTR, type XMe } from '@/utils/x/post';

export type XList = 'likes' | 'bookmarks' | 'following';

// Where each list is: likes and bookmarks are the two tabs of the History page.
export function listPath(list: XList, handle: string): string {
    switch (list) {
        case 'likes': return '/i/history/likes';
        case 'bookmarks': return '/i/history';
        case 'following': return `/${handle}/following`;
    }
}

export function readMe(): XMe | null {
    const json = document.documentElement.getAttribute(ME_ATTR);
    if (!json) return null;
    try {
        return JSON.parse(json) as XMe;
    } catch {
        return null;
    }
}

// The bridge writes it once X has rendered the page.
export async function waitForMe(signal: AbortSignal, timeoutMs = 15_000): Promise<XMe | null> {
    const started = Date.now();
    for (;;) {
        const me = readMe();
        if (me || Date.now() - started > timeoutMs) return me;
        await sleep(300, signal);
    }
}

const COLUMN = '[data-testid="primaryColumn"]';
// A pause between steps: X loads a page of the list when the end comes into view.
const STEP_MS = 350;
// The end of the list: at the bottom, nothing new and no spinner for this long.
const END_MS = 8_000;
const RETRIES = 5;

export interface ReadPosts { works: WorkPayload[]; withoutMedia: number }

// Posts of the list open on this page, in its order (newest first). Posts without media are counted, not kept.
export async function readPosts(signal: AbortSignal, onProgress: (read: number) => void): Promise<ReadPosts> {
    const works = new Map<string, WorkPayload>();
    const withoutMedia = new Set<string>();
    await scrollThrough(signal, () => {
        document.querySelectorAll(`${COLUMN} ${ARTICLE_SELECTOR}`).forEach((article) => {
            const post = readPost(article);
            if (!post) return;
            const id = post.work.externalId;
            if (post.isWork) works.set(id, post.work);
            else withoutMedia.add(id);
        });
        onProgress(works.size + withoutMedia.size);
        return works.size + withoutMedia.size;
    });
    return { works: [...works.values()], withoutMedia: withoutMedia.size };
}

// Accounts on my Following page, in its order (the latest followed first).
export async function readFollowing(signal: AbortSignal, onProgress: (read: number) => void): Promise<WorkPayload['artist'][]> {
    const artists = new Map<string, WorkPayload['artist']>();
    await scrollThrough(signal, () => {
        document.querySelectorAll(`${COLUMN} [data-testid="UserCell"]`).forEach((cell) => {
            const testId = cell.querySelector('[data-testid$="-unfollow"], [data-testid$="-follow"]')?.getAttribute('data-testid');
            const userId = testId?.match(/^(\d+)-/)?.[1];
            if (!userId || artists.has(userId)) return;
            const artist = artistFromBox(userId, cell);
            if (artist) artists.set(userId, artist);
        });
        onProgress(artists.size);
        return artists.size;
    });
    return [...artists.values()];
}

// Scrolls the page down a screen at a time, reading after each step, until the end: at the bottom with nothing new
// and no spinner for END_MS. X's "Retry" (after too many requests) is pressed a few times, waiting longer each time.
async function scrollThrough(signal: AbortSignal, read: () => number): Promise<void> {
    window.scrollTo(0, 0);
    // X renders the list after the page: wait for its first rows, or its "nothing here yet" message.
    const started = Date.now();
    while (read() === 0 && !document.querySelector(`${COLUMN} [data-testid="emptyState"]`) && Date.now() - started < 15_000) {
        await sleep(300, signal);
    }
    let count = read();
    let lastNew = Date.now();
    let retries = 0;
    for (;;) {
        window.scrollBy(0, Math.round(window.innerHeight * 0.8));
        await sleep(STEP_MS, signal);
        const now = read();
        if (now > count) {
            count = now;
            lastNew = Date.now();
            continue;
        }
        const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 20;
        if (!atBottom) continue;
        const retry = [...document.querySelectorAll<HTMLElement>(`${COLUMN} button, ${COLUMN} [role="button"]`)]
            .find((b) => b.textContent?.trim() === 'Retry');
        if (retry) {
            if (retries >= RETRIES) throw new Error('X stopped loading the list (too many requests). Try again later.');
            retries++;
            await sleep(5000 * retries, signal);
            retry.click();
            lastNew = Date.now();
            continue;
        }
        if (document.querySelector(`${COLUMN} [role="progressbar"]`)) {
            lastNew = Math.max(lastNew, Date.now() - END_MS / 2);
            continue;
        }
        if (Date.now() - lastNew > END_MS) return;
    }
}

export function sleep(ms: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(signal.reason);
        const timer = setTimeout(resolve, ms);
        signal.addEventListener('abort', () => {
            clearTimeout(timer);
            reject(signal.reason);
        }, { once: true });
    });
}

// The file for POST /me/import, in the export format (docs/api.md): likes → Liked, bookmarks → Later unless also
// liked, followed accounts → Watching. X's lists have no dates of the like or bookmark: addedAt goes down from now
// in list order (likes first, then bookmarks), so the Library keeps X's order.
export function buildXImportFile(liked: WorkPayload[], bookmarked: WorkPayload[], followed: WorkPayload['artist'][],
    now = Date.now()) {
    const likedIds = new Set(liked.map((w) => w.externalId));
    const entries = [
        ...liked.map((w) => ({ w, status: 'Liked' })),
        ...bookmarked.filter((w) => !likedIds.has(w.externalId)).map((w) => ({ w, status: 'Queued' })),
    ];
    const works = entries.map(({ w, status }, i) => ({
        platform: 'X',
        externalId: w.externalId,
        url: w.url,
        title: w.title,
        thumbnailUrl: w.thumbnailUrl,
        mediaType: w.mediaType,
        publishedAt: w.publishedAt,
        tags: w.tags,
        status,
        addedAt: new Date(now - i).toISOString(),
        artist: profile(w.artist),
    }));
    const artists = followed.map((a, i) => ({
        displayName: a.displayName ?? a.handle ?? a.externalId,
        status: 'Watching',
        addedAt: new Date(now - i).toISOString(),
        profiles: [{ platform: 'X', ...profile(a) }],
    }));
    return { version: 1, works, artists };
}

function profile(a: WorkPayload['artist']) {
    return {
        externalId: a.externalId,
        profileUrl: a.profileUrl,
        handle: a.handle,
        displayName: a.displayName,
        avatarUrl: a.avatarUrl,
    };
}

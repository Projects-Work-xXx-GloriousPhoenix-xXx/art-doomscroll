import { GRID_CELL_SELECTOR, ME_ATTR, POST_ATTR, toXPost, type XMe, type XTweet, type XUser } from '@/utils/x/post';

// Runs in x.com's own page world: React's fiber properties on the DOM nodes are visible only here, not to the
// extension's content scripts (isolated world). For each post (article[data-testid="tweet"]) it walks up the
// fiber to the component that holds X's post object and writes the post as JSON into the article's
// data-ad-post attribute, which x.content.ts reads. The cells of a profile's Media grid have no post in their props:
// their post is read from X's Redux store by the id in the cell's link. See docs/x-dependencies.md.
export default defineContentScript({
    matches: ['*://x.com/*'],
    world: 'MAIN',
    runAt: 'document_idle',
    main() {
        scan();
        let scheduled = false;
        new MutationObserver(() => {
            if (scheduled) return;
            scheduled = true;
            requestAnimationFrame(() => {
                scheduled = false;
                scan();
            });
        }).observe(document.body, { childList: true, subtree: true });
    },
});

const ARTICLE_SELECTOR = 'article[data-testid="tweet"]';
// The post's own permalink: the link around its time (a quoted post inside has its own, deeper).
const KEY_ATTR = 'data-ad-post-key';
// How far up from the article to look for the props (13 when checked; X may add wrappers).
const MAX_DEPTH = 40;

function scan() {
    writeMe();
    scanGrid();
    document.querySelectorAll<HTMLElement>(ARTICLE_SELECTOR).forEach((article) => {
        // X reuses article elements for other posts while scrolling: re-read when the permalink changes.
        const key = article.querySelector('a[href*="/status/"] time')?.parentElement?.getAttribute('href') ?? '';
        if (article.getAttribute(KEY_ATTR) === key && article.hasAttribute(POST_ATTR)) return;

        const tweet = findTweet(article);
        const post = tweet ? toXPost(tweet) : null;
        article.setAttribute(KEY_ATTR, key);
        article.setAttribute(POST_ATTR, post ? JSON.stringify(post) : '');
    });
}

// X's Redux store, found once through the props of a provider above a grid cell (14 levels up when checked).
interface Store {
    getState(): {
        session?: { user_id?: string };
        entities?: {
            tweets?: { entities?: Record<string, StoredTweet> };
            users?: { entities?: Record<string, XUser> };
        };
    };
}
// The store keeps posts normalized: the author (and a reposted post) by id.
type StoredTweet = Omit<XTweet, 'user' | 'retweeted_status'> & { user?: string | XUser; retweeted_status?: string | XTweet };
let store: Store | null = null;

const STATUS_LINK = /\/status\/(\d+)\//;

// The signed-in account for Import from X, once per page: its id, handle and counts.
function writeMe() {
    if (document.documentElement.hasAttribute(ME_ATTR)) return;
    const column = document.querySelector<HTMLElement>('[data-testid="primaryColumn"]');
    if (!column) return;
    store ??= findStore(column);
    const state = store?.getState();
    const id = state?.session?.user_id;
    const user = id ? state?.entities?.users?.entities?.[id] as (XUser & { favourites_count?: number; friends_count?: number }) | undefined : undefined;
    if (!id || !user?.screen_name) return;
    const me: XMe = { id, handle: user.screen_name, likes: user.favourites_count, following: user.friends_count };
    document.documentElement.setAttribute(ME_ATTR, JSON.stringify(me));
}

function scanGrid() {
    document.querySelectorAll<HTMLElement>(GRID_CELL_SELECTOR).forEach((cell) => {
        // Cells are reused while scrolling, as articles: re-read when the link changes.
        const href = cell.querySelector('a[href*="/status/"]')?.getAttribute('href') ?? '';
        if (cell.getAttribute(KEY_ATTR) === href && cell.hasAttribute(POST_ATTR)) return;
        const id = href.match(STATUS_LINK)?.[1];
        const tweet = id ? storedTweet(cell, id) : null;
        // Not in the store yet: read again on the next change.
        if (!tweet) return;
        const post = toXPost(tweet);
        cell.setAttribute(KEY_ATTR, href);
        cell.setAttribute(POST_ATTR, post ? JSON.stringify(post) : '');
    });
}

function storedTweet(cell: HTMLElement, id: string): XTweet | null {
    store ??= findStore(cell);
    const entities = store?.getState().entities;
    const users = entities?.users?.entities ?? {};
    const tweets = entities?.tweets?.entities ?? {};
    const resolve = (t: StoredTweet | undefined): XTweet | null => {
        if (!t) return null;
        const user = typeof t.user === 'string' ? users[t.user] : t.user;
        const original = typeof t.retweeted_status === 'string' ? tweets[t.retweeted_status] : t.retweeted_status;
        return { ...t, user, retweeted_status: original ? resolve(original as StoredTweet) ?? undefined : undefined };
    };
    return resolve(tweets[id]);
}

function findStore(el: HTMLElement): Store | null {
    const fiberKey = Object.keys(el).find((k) => k.startsWith('__reactFiber$'));
    if (!fiberKey) return null;
    type Fiber = { return?: Fiber | null; memoizedProps?: { value?: { store?: Store } } | null };
    let fiber = (el as unknown as Record<string, Fiber | undefined>)[fiberKey];
    for (let depth = 0; fiber && depth < MAX_DEPTH; depth++, fiber = fiber.return ?? undefined) {
        const candidate = fiber.memoizedProps?.value?.store;
        if (typeof candidate?.getState === 'function') return candidate;
    }
    return null;
}

function findTweet(article: HTMLElement): XTweet | null {
    const fiberKey = Object.keys(article).find((k) => k.startsWith('__reactFiber$'));
    if (!fiberKey) return null;
    type Fiber = { return?: Fiber | null; memoizedProps?: { tweet?: XTweet } | null };
    let fiber = (article as unknown as Record<string, Fiber | undefined>)[fiberKey];
    for (let depth = 0; fiber && depth < MAX_DEPTH; depth++, fiber = fiber.return ?? undefined) {
        const tweet = fiber.memoizedProps?.tweet;
        if (tweet?.id_str) return tweet;
    }
    return null;
}

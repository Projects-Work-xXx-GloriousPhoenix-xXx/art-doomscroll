import { POST_ATTR, toXPost, type XTweet } from '@/utils/x/post';

// Runs in x.com's own page world: React's fiber properties on the DOM nodes are visible only here, not to the
// extension's content scripts (isolated world). For each post (article[data-testid="tweet"]) it walks up the
// fiber to the component that holds X's post object and writes the post as JSON into the article's
// data-ad-post attribute, which x.content.ts reads. See docs/x-dependencies.md.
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

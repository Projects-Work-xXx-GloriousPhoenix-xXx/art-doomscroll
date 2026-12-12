// Reads posts and profiles from the x.com page (content script, isolated world). Posts come from the bridge's
// data-ad-post attribute (entrypoints/x-bridge.content.ts); profiles from the page's schema.org JSON.
// See docs/x-dependencies.md.
import type { WorkPayload } from '@/utils/pixiv/api';
import { POST_ATTR, type XPost } from '@/utils/x/post';
import { getStatusId } from '@/utils/x/urls';

export const ARTICLE_SELECTOR = 'article[data-testid="tweet"]';
// The media viewer: a modal over the page.
const VIEWER_SELECTOR = '[role="dialog"][aria-modal="true"]';
const PROFILE_SCHEMA_SELECTOR = 'script[data-testid="UserProfileSchema-test"]';
// X renders the page after the URL changes: how long to wait for the post or the profile to appear.
const WAIT_MS = 10_000;

// The post of an article, or null while the bridge has not read it (or could not).
export function readPost(article: Element): XPost | null {
    const json = article.getAttribute(POST_ATTR);
    if (!json) return null;
    try {
        return JSON.parse(json) as XPost;
    } catch {
        return null;
    }
}

// The post an element (a Like, a Bookmark) belongs to: its article, or in the media viewer (/status/<id>/photo/1,
// /video/1: the post's media full size, with its own action bar under them and the post beside), the URL's post.
export function postOf(el: Element): XPost | null {
    const article = el.closest(ARTICLE_SELECTOR);
    if (article) return readPost(article);
    if (!el.closest(VIEWER_SELECTOR)) return null;
    const id = getStatusId(location.href);
    return id ? findPost(id) : null;
}

// The post with this id on the page (a post page shows it as one of its articles).
export function findPost(id: string): XPost | null {
    for (const article of document.querySelectorAll(ARTICLE_SELECTOR)) {
        const post = readPost(article);
        // A repost of it counts too: the post is the original.
        if (post?.work.externalId === id) return post;
    }
    return null;
}

export function waitForPost(id: string, signal?: AbortSignal): Promise<XPost | null> {
    return waitFor(() => findPost(id), signal);
}

interface ProfileSchema {
    mainEntity?: {
        identifier?: string;
        name?: string;
        additionalName?: string;
        image?: { contentUrl?: string };
    };
}

// The profile page's artist. Its schema JSON stays from the previous profile for a moment after navigating:
// only the one whose handle matches counts.
export function waitForProfile(handle: string, signal?: AbortSignal): Promise<WorkPayload['artist'] | null> {
    return waitFor(() => {
        const json = document.querySelector(PROFILE_SCHEMA_SELECTOR)?.textContent;
        if (!json) return null;
        let entity: ProfileSchema['mainEntity'];
        try {
            entity = (JSON.parse(json) as ProfileSchema).mainEntity;
        } catch {
            return null;
        }
        if (!entity?.identifier || entity.additionalName?.toLowerCase() !== handle) return null;
        return {
            externalId: entity.identifier,
            profileUrl: `https://x.com/i/user/${entity.identifier}`,
            handle: entity.additionalName,
            displayName: entity.name,
            avatarUrl: entity.image?.contentUrl,
        };
    }, signal);
}

function waitFor<T>(read: () => T | null, signal?: AbortSignal): Promise<T | null> {
    const found = read();
    if (found !== null) return Promise.resolve(found);
    return new Promise((resolve) => {
        const finish = (value: T | null) => {
            observer.disconnect();
            clearTimeout(timer);
            signal?.removeEventListener('abort', abort);
            resolve(value);
        };
        const abort = () => finish(null);
        const observer = new MutationObserver(() => {
            const value = read();
            if (value !== null) finish(value);
        });
        observer.observe(document.documentElement, {
            childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: [POST_ATTR],
        });
        const timer = setTimeout(() => finish(read()), WAIT_MS);
        signal?.addEventListener('abort', abort);
    });
}

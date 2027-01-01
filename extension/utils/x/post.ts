// X's post object (React props of article[data-testid="tweet"], read by the page-world bridge) → WorkPayload.
// Pure: runs in the bridge (page world). See docs/x-dependencies.md for the fields.
import { isoDate, type WorkPayload } from '@/utils/pixiv/api';
import type { MediaType } from '@/utils/types';

// The attribute the bridge puts on each post's article (and each cell of a profile's Media grid): this JSON (XPost),
// or "" for one it could not read.
export const POST_ATTR = 'data-ad-post';

// The signed-in X account, from X's store, on <html> (Import from X): this JSON (XMe).
export const ME_ATTR = 'data-ad-me';

export interface XMe {
    id: string;
    handle: string;
    // The profile's counts: likes include posts without media; following, all accounts.
    likes?: number;
    following?: number;
}

// A cell of a profile's Media grid (/<handle>/media, Photos or Videos): a thumbnail linking to
// /<handle>/status/<id>/photo/1, with no article around it.
export const GRID_CELL_SELECTOR = 'li[role="listitem"][id^="verticalGridItem-"]';

// A post as the extension sees it: the work payload, plus whether it is one (has media).
export interface XPost {
    work: WorkPayload;
    // Photos, videos or GIFs: a post without media is not a work (its author still is an artist).
    isWork: boolean;
}

export interface XUser {
    id_str?: string;
    screen_name?: string;
    name?: string;
    profile_image_url_https?: string;
}

interface XMedia {
    type?: string; // photo, video, animated_gif
    media_url_https?: string;
}

export interface XTweet {
    id_str?: string;
    full_text?: string;
    display_text_range?: [number, number];
    // "Wed Oct 10 20:19:24 +0000 2018"
    created_at?: string;
    user?: XUser;
    extended_entities?: { media?: XMedia[] };
    retweeted_status?: XTweet;
}

const TITLE_MAX = 120;

// A repost is shown as the original post: the work and the artist are the original's.
export function toXPost(tweet: XTweet): XPost | null {
    const post = tweet.retweeted_status ?? tweet;
    const id = post.id_str;
    const user = post.user;
    if (!id || !user?.id_str) return null;

    const media = post.extended_entities?.media ?? [];
    const first = media[0];
    const work: WorkPayload = {
        platform: 'X',
        externalId: id,
        url: `https://x.com/i/status/${id}`,
        title: title(post),
        thumbnailUrl: first?.media_url_https ? thumbnail(first.media_url_https) : undefined,
        mediaType: media.length ? mediaType(media) : undefined,
        publishedAt: isoDate(post.created_at),
        tags: hashtags(post.full_text),
        artist: {
            externalId: user.id_str,
            profileUrl: `https://x.com/i/user/${user.id_str}`,
            handle: user.screen_name,
            displayName: user.name,
            avatarUrl: user.profile_image_url_https?.replace(/_normal(\.\w+)$/, '_400x400$1'),
        },
    };
    return { work, isWork: media.length > 0 };
}

// Any video makes the post a video; then a GIF an animation; photos only are an image.
function mediaType(media: XMedia[]): MediaType {
    if (media.some((m) => m.type === 'video')) return 'Video';
    if (media.some((m) => m.type === 'animated_gif')) return 'Animation';
    return 'Image';
}

// pbs.twimg.com/media/<id>.jpg (a video: amplify_video_thumb/…/<id>.jpg) → the small size, ~680px.
function thumbnail(url: string): string {
    const match = url.match(/^(.*)\.(jpg|jpeg|png|webp)$/i);
    if (!match) return url;
    return `${match[1]}?format=${match[2]!.toLowerCase() === 'png' ? 'png' : 'jpg'}&name=small`;
}

// "#フリーレン" → フリーレン; none is an answer too (most posts have none).
function hashtags(text: string | undefined): string[] | undefined {
    return text === undefined ? undefined : [...text.matchAll(/(?<![\p{L}\p{N}_\/&])[#＃]([\p{L}\p{M}\p{N}_]+)/gu)].map((m) => m[1]!);
}

// The text without the trailing media link (display_text_range) and other t.co links, its first line, shortened.
function title(post: XTweet): string | undefined {
    const chars = Array.from(post.full_text ?? '');
    const [start, end] = post.display_text_range ?? [0, chars.length];
    const text = chars.slice(start, end).join('')
        .replace(/https:\/\/t\.co\/\w+/g, '')
        .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    const line = text.split('\n').map((l) => l.trim()).find((l) => l.length > 0);
    if (!line) return undefined;
    return line.length > TITLE_MAX ? `${line.slice(0, TITLE_MAX - 1).trimEnd()}…` : line;
}

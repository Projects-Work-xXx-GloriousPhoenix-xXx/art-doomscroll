import type { MediaType, Platform } from "../types";

export function getUserId(url: string): string | null {
    const match = new URL(url).pathname.match(/^\/(?:en\/)?users\/(\d+)/);
    return match?.[1] ?? null;
}

export function getArtworkId(url: string): string | null {
    const match = new URL(url).pathname.match(/^\/(?:en\/)?artworks\/(\d+)/);
    return match?.[1] ?? null;
}

interface PixivIllust {
    illustId: string;
    illustTitle: string;
    userId: string;
    userName: string;
    userAccount?: string;
    urls: { thumb?: string; small?: string };
    // 0 illustration, 1 manga, 2 ugoira (an animation).
    illustType?: number;
    // When the work was posted, ISO 8601 with Japan's offset.
    createDate?: string;
    tags?: { tags?: { tag?: string }[] };
}

export interface WorkPayload {
    platform: Platform;
    externalId: string;
    url: string;
    title?: string;
    thumbnailUrl?: string;
    // Omitted: the API keeps what it has (Image for a new work).
    mediaType?: MediaType;
    // When the work was posted on the platform (ISO 8601): the earliest copy of a merged work is its main
    // (docs/duplicates.md).
    publishedAt?: string;
    // The site's own tags, as they are: the API finds the work's characters and series by them (docs/categories.md).
    // Omitted: not known here. Empty: it has none.
    tags?: string[];
    artist: {
        externalId: string;
        profileUrl: string;
        handle?: string;
        displayName?: string;
        avatarUrl?: string;
    };
}

interface PixivUser {
    userId: string;
    name: string;
    pixivId: string;
    imageBig: string;
}

export async function fetchWork(id: string): Promise<WorkPayload> {
    const res = await fetch(`/ajax/illust/${id}`);
    const json = await res.json();
    if (!res.ok || json.error) {
        throw new Error(`Pixiv: ${json.message ?? res.status}`);
    }

    const illust = json.body as PixivIllust;
    const artist = await fetchArtist(illust.userId).catch(() => ({
        externalId: illust.userId,
        profileUrl: `https://www.pixiv.net/users/${illust.userId}`,
        handle: illust.userAccount,
        displayName: illust.userName,
    }));

    return {
        platform: 'Pixiv',
        externalId: illust.illustId,
        url: `https://www.pixiv.net/artworks/${illust.illustId}`,
        title: illust.illustTitle,
        thumbnailUrl: illust.urls.small ?? illust.urls.thumb,
        mediaType: pixivMediaType(illust.illustType),
        publishedAt: isoDate(illust.createDate),
        tags: tagNames(illust.tags?.tags?.map((t) => t.tag)),
        artist
    };
}

// Tags for the payload: only if the site gave a list.
export function tagNames(tags: (string | undefined)[] | null | undefined): string[] | undefined {
    return tags?.filter((t): t is string => typeof t === 'string' && t.length > 0);
}

// A date the API can read, or nothing.
export function isoDate(value: string | undefined): string | undefined {
    if (!value) return undefined;
    const time = Date.parse(value);
    return Number.isNaN(time) ? undefined : new Date(time).toISOString();
}

// Pixiv's illustType: 2 is an ugoira (frames played as an animation); illustrations and manga are images.
export function pixivMediaType(illustType: number | undefined): MediaType {
    return illustType === 2 ? 'Animation' : 'Image';
}

export async function fetchArtist(userId: string): Promise<WorkPayload['artist']> {
    const res = await fetch(`/ajax/user/${userId}?full=0`);
    const json = await res.json();
    if (!res.ok || json.error) {
        throw new Error(`Pixiv: ${json.message ?? res.status}`);
    }

    const user = json.body as PixivUser;
    return {
        externalId: user.userId,
        profileUrl: `https://www.pixiv.net/users/${user.userId}`,
        handle: user.pixivId,
        displayName: user.name,
        avatarUrl: user.imageBig,
    };
}
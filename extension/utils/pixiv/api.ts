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
}

export interface WorkPayload {
    platform: Platform;
    externalId: string;
    url: string;
    title?: string;
    thumbnailUrl?: string;
    // Omitted: the API keeps what it has (Image for a new work).
    mediaType?: MediaType;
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
        artist
    };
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
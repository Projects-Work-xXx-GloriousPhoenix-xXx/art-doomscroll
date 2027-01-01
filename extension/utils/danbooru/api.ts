import type { MediaType } from '../types';
import { isoDate, type WorkPayload } from '../pixiv/api';

// Danbooru (docs/danbooru-dependencies.md): its public JSON API, same-origin from the content script (the page's
// URL + .json). A work is a post; its artist is the post's artist tag, since Danbooru has no artist accounts: the tag
// name is the artist's id, its posts are the profile. Danbooru has no titles: the characters and the series stand in.

export const ORIGIN = 'https://danbooru.donmai.us';

// Artist-category tags that are not an artist.
const NOT_ARTISTS = new Set(['banned_artist', 'voice_actor']);
// A post without an artist tag still has to be saved with one.
const UNKNOWN_ARTIST: WorkPayload['artist'] = {
    externalId: 'unknown_artist',
    profileUrl: `${ORIGIN}/posts?tags=artist_request`,
    displayName: 'Unknown artist',
};

export interface DanbooruPost {
    id: number;
    created_at?: string;
    tag_string_artist?: string;
    tag_string_character?: string;
    tag_string_copyright?: string;
    file_ext?: string;
    preview_file_url?: string | null;
    media_asset?: { variants?: { type: string; url: string }[] };
}

export function getPostId(url: string): string | null {
    const match = new URL(url).pathname.match(/^\/posts\/(\d+)/);
    return match?.[1] ?? null;
}

export function postUrl(id: string | number): string {
    return `${ORIGIN}/posts/${id}`;
}

// An artist's own page (/artists/123), or a search for one tag only (/posts?tags=name): the tag's category decides
// whether it is an artist, so the caller checks it (fetchArtistTag).
export type ArtistPage = { kind: 'id'; id: string } | { kind: 'tag'; name: string };

export function getArtistPage(url: string): ArtistPage | null {
    const u = new URL(url);
    const byId = u.pathname.match(/^\/artists\/(\d+)\/?$/);
    if (byId?.[1]) return { kind: 'id', id: byId[1] };
    if (u.pathname !== '/posts' && u.pathname !== '/posts/') return null;
    const tags = (u.searchParams.get('tags') ?? '').trim().split(/\s+/).filter(Boolean);
    const tag = tags.length === 1 ? tags[0] : undefined;
    if (!tag || tag.includes(':') || /^[-~]/.test(tag)) return null;
    return { kind: 'tag', name: tag.toLowerCase() };
}

export async function fetchWork(id: string): Promise<WorkPayload> {
    return postToWork(await getJson<DanbooruPost>(`/posts/${id}.json`));
}

export function postToWork(post: DanbooruPost): WorkPayload {
    return {
        platform: 'Danbooru',
        externalId: String(post.id),
        url: postUrl(post.id),
        title: titleOf(post),
        thumbnailUrl: thumbnailOf(post),
        mediaType: mediaTypeOf(post.file_ext),
        // When it was uploaded to Danbooru (always after the original: the original stays a merged work's main).
        publishedAt: isoDate(post.created_at),
        // Only these two kinds can be categories.
        tags: post.tag_string_character === undefined ? undefined
            : [...tagsOf(post.tag_string_character), ...tagsOf(post.tag_string_copyright)],
        artist: artistOf(post),
    };
}

export async function fetchArtist(page: ArtistPage): Promise<WorkPayload['artist'] | null> {
    if (page.kind === 'id') {
        const artist = await getJson<{ name: string }>(`/artists/${page.id}.json`);
        return artistFromTag(artist.name);
    }
    const tags = await getJson<{ name: string; category: number }[]>(
        `/tags.json?search[name]=${encodeURIComponent(page.name)}&only=name,category`);
    // Category 1: artist.
    const tag = tags.find((t) => t.name === page.name);
    return tag?.category === 1 && !NOT_ARTISTS.has(tag.name) ? artistFromTag(tag.name) : null;
}

export function artistFromTag(name: string): WorkPayload['artist'] {
    return {
        externalId: name,
        profileUrl: `${ORIGIN}/posts?tags=${encodeURIComponent(name)}`,
        displayName: tagLabel(name),
    };
}

function artistOf(post: DanbooruPost): WorkPayload['artist'] {
    const name = tagsOf(post.tag_string_artist).find((t) => !NOT_ARTISTS.has(t));
    return name ? artistFromTag(name) : UNKNOWN_ARTIST;
}

// "hatsune miku, kagamine rin and 2 more (vocaloid)"; the series alone; or none.
function titleOf(post: DanbooruPost): string | undefined {
    const characters = tagsOf(post.tag_string_character).map(tagLabel);
    const series = tagsOf(post.tag_string_copyright).map(tagLabel)[0];
    if (characters.length === 0) return series;
    const shown = characters.slice(0, 2).join(', ') + (characters.length > 2 ? ` and ${characters.length - 2} more` : '');
    // A character tag often names the series already ("saber (fate)").
    return series && !shown.includes(`(${series})`) ? `${shown} (${series})` : shown;
}

// The 360px preview (the site's tiles), else the 180px one.
function thumbnailOf(post: DanbooruPost): string | undefined {
    const variants = post.media_asset?.variants ?? [];
    return variants.find((v) => v.type === '360x360')?.url
        ?? variants.find((v) => v.type === '180x180')?.url
        ?? post.preview_file_url
        ?? undefined;
}

// A zip is an ugoira (Pixiv's frame animation, kept as frames).
function mediaTypeOf(ext: string | undefined): MediaType {
    if (ext === 'mp4' || ext === 'webm') return 'Video';
    if (ext === 'gif' || ext === 'zip') return 'Animation';
    return 'Image';
}

function tagsOf(value: string | undefined): string[] {
    return (value ?? '').split(' ').filter(Boolean);
}

// As Danbooru shows a tag: underscores as spaces.
function tagLabel(tag: string): string {
    return tag.replace(/_/g, ' ');
}

async function getJson<T>(path: string): Promise<T> {
    const res = await fetch(path, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Danbooru: ${res.status}`);
    return (await res.json()) as T;
}

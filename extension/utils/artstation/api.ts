import type { MediaType } from '../types';
import { isoDate, tagNames, type WorkPayload } from '../pixiv/api';

// ArtStation (docs/artstation-dependencies.md): the JSON its own pages load, same-origin from the content script.
// A work is a project (/artwork/<hash_id>), which may hold several pictures: the cover stands for it. The artist is
// the project's user, by their numeric id (a username can change).

export const ORIGIN = 'https://www.artstation.com';

export interface ArtStationUser {
    id: number;
    username: string;
    full_name?: string;
    medium_avatar_url?: string | null;
}

export interface ArtStationProject {
    hash_id: string;
    title?: string;
    permalink?: string;
    cover_url?: string | null;
    published_at?: string | null;
    created_at?: string | null;
    assets?: { asset_type?: string }[];
    tags?: string[] | null;
    user: ArtStationUser;
}

// First path segments that are ArtStation's own pages, not a user's profile.
const NOT_PROFILES = new Set([
    'artwork', 'artworks', 'projects', 'users', 'search', 'marketplace', 'learning', 'prints', 'jobs', 'studios',
    'blogs', 'contests', 'challenges', 'channels', 'community', 'about', 'subscribe', 'settings', 'messages',
    'notifications', 'registration', 'api', 'magazine', 'guides', 'schools', 'hire', 'events', 'playlists',
]);

export function getProjectId(url: string): string | null {
    const match = new URL(url).pathname.match(/^\/artwork\/([A-Za-z0-9]+)\/?$/);
    return match?.[1] ?? null;
}

export function projectUrl(hashId: string): string {
    return `${ORIGIN}/artwork/${hashId}`;
}

// A user's profile (/name and its tabs, /name/likes, /name/albums/1, …): the username, else null.
export function getProfileUsername(url: string): string | null {
    const first = new URL(url).pathname.split('/')[1] ?? '';
    if (!/^[A-Za-z0-9_-]{2,}$/.test(first) || NOT_PROFILES.has(first.toLowerCase())) return null;
    return first;
}

export async function fetchWork(hashId: string): Promise<WorkPayload> {
    return projectToWork(await getJson<ArtStationProject>(`/projects/${hashId}.json`));
}

export function projectToWork(project: ArtStationProject): WorkPayload {
    return {
        platform: 'ArtStation',
        externalId: project.hash_id,
        url: projectUrl(project.hash_id),
        title: project.title?.trim() || undefined,
        thumbnailUrl: thumbnailOf(project.cover_url),
        mediaType: mediaTypeOf(project),
        publishedAt: isoDate(project.published_at ?? project.created_at ?? undefined),
        tags: tagNames(project.tags),
        artist: userToArtist(project.user),
    };
}

// The profile page's user; null if there is none (a page of ArtStation's own that looked like a profile).
export async function fetchArtist(username: string): Promise<WorkPayload['artist'] | null> {
    try {
        return userToArtist(await getJson<ArtStationUser>(`/users/${encodeURIComponent(username)}.json`));
    } catch {
        return null;
    }
}

export function userToArtist(user: ArtStationUser): WorkPayload['artist'] {
    return {
        externalId: String(user.id),
        // Not `permalink`: the likes list gives it as http://.
        profileUrl: `${ORIGIN}/${user.username}`,
        handle: user.username,
        displayName: user.full_name?.trim() || user.username,
        avatarUrl: user.medium_avatar_url ?? undefined,
    };
}

// The cover in the "small" size (about 400px wide, as the site's tiles); "medium" is several times bigger.
function thumbnailOf(cover: string | null | undefined): string | undefined {
    if (!cover) return undefined;
    return cover.replace(/\/(?:medium|large|4k)\//, '/small/');
}

// A project led by a video (an uploaded clip or an embedded player) is a video; 3D viewers and panoramas show a
// still cover, so they stay images.
function mediaTypeOf(project: ArtStationProject): MediaType {
    const first = project.assets?.[0]?.asset_type;
    return first === 'video' || first === 'video_clip' ? 'Video' : 'Image';
}

async function getJson<T>(path: string): Promise<T> {
    const res = await fetch(path, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
    if (!res.ok) throw new Error(`ArtStation: ${res.status}`);
    return (await res.json()) as T;
}

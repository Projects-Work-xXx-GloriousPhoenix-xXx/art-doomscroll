export type WorkStatus = 'Queued' | 'Liked' | 'Disliked';
export type ArtistStatus = 'Queued' | 'Watching' | 'Seen';
// What a work is: a still image, an animation (Pixiv's ugoira, a GIF) or a video.
export type MediaType = 'Image' | 'Animation' | 'Video';
export const MEDIA_TYPES: readonly MediaType[] = ['Image', 'Animation', 'Video'];

export const WORK_STATUSES: readonly WorkStatus[] = ['Liked', 'Queued', 'Disliked'];
export const ARTIST_STATUSES: readonly ArtistStatus[] = ['Watching', 'Queued', 'Seen'];

// The platforms the extension saves from, in the order the site lists them.
export const PLATFORMS = ['Pixiv', 'X', 'Danbooru', 'ArtStation', 'DeviantArt'] as const;
export type Platform = (typeof PLATFORMS)[number];

export interface Page<T> {
    pageNumber: number;
    pageSize: number;
    totalCount: number;
    totalPages: number;
    hasPrevious: boolean;
    hasNext: boolean;
    items: T[];
}

export interface Work {
    id: string;
    platform: string;
    externalId: string;
    url: string;
    title: string | null;
    thumbnailUrl: string | null;
    mediaType: MediaType;
    status: WorkStatus;
    addedAt: string;
    // Last status change (or when added).
    updatedAt: string;
    artist: {
        id: string;
        displayName: string;
        handle: string | null;
        profileUrl: string;
        avatarUrl: string | null;
        status: ArtistStatus | null;
    };
    // Merged works (docs/duplicates.md): every source in my library, the main (this work) first; one when not
    // merged. conflict: their statuses differ, until one is chosen (the Conflicts page).
    sources: WorkSource[];
    conflict: boolean;
    // The picture is gone from the site, and every other copy's too (docs/unavailable.md); null while one is there.
    unavailableSince: string | null;
    // My own first, then characters, then series (docs/categories.md).
    categories: Category[];
}

// What a work shows: a character or a series, found by the sites' tags, or a category of my own.
export interface Category {
    id: string;
    name: string;
    kind: 'Own' | 'Character' | 'Series';
}

// GET /categories: my works' categories with how many works each has, most first; uncategorized: works with none.
export interface CategoryCounts {
    total: number;
    uncategorized: number;
    categories: (Category & { works: number })[];
}

export interface WorkSource {
    id: string;
    platform: string;
    externalId: string;
    url: string;
    title: string | null;
    mediaType: MediaType;
    status: WorkStatus;
    publishedAt: string | null;
}

// POST /me/merges/works and /artists: the merge (for undo) and whether the statuses now differ.
export interface MergeResult {
    mergeId: string;
    groupId: string;
    conflict: boolean;
    // Set on the page for a split (POST /works/{id}/split), which is undone the same way.
    split?: boolean;
}

// GET /me/duplicates: groups the server thinks may be the same (by pictures, titles and names), best first, each item
// as the list shows it (the whole merged work or artist).
export interface Duplicates {
    works: DuplicateGroup<Work>[];
    artists: DuplicateGroup<Artist>[];
}

// Items joined by pairs that look the same: A like B and B like C, even if A and C do not look alike.
export interface DuplicateGroup<T> {
    items: T[];
    pairs: DuplicatePair[];
}

export interface DuplicatePair {
    aId: string;
    bId: string;
    // 1: almost certain; less: similar.
    score: number;
    reason: string;
}

// GET /me/duplicates/works-in-common: a work by each of the two artists, and why they count as one.
export interface WorkInCommon {
    a: WorkInCommonSide;
    b: WorkInCommonSide;
    reason: string;
}

export interface WorkInCommonSide {
    id: string;
    title: string | null;
    thumbnailUrl: string | null;
    url: string;
    platform: string;
    mediaType: MediaType;
}

// POST /me/duplicates/answer: the merge, if some were the same, and the pairs answered (to undo both).
export interface DuplicateAnswer {
    merge: MergeResult | null;
    answered: string[];
}

// GET /me/conflicts: merged works and artists of my library whose statuses differ.
export interface Conflicts {
    works: Work[];
    artists: Artist[];
}

// An item of GET /artists: my library entry for the artist, their profiles, and a preview of my works by them.
export interface Artist {
    id: string;
    displayName: string;
    status: ArtistStatus;
    note: string | null;
    addedAt: string;
    profiles: {
        platform: string;
        handle: string | null;
        profileUrl: string;
        avatarUrl: string | null;
    }[];
    workCount: number;
    recentWorks: {
        id: string;
        url: string;
        thumbnailUrl: string | null;
        mediaType: MediaType;
        status: WorkStatus;
    }[];
    // Merged artists: every artist of the group, the main (this one) first; profiles and works cover them all.
    sources: { id: string; displayName: string; status: ArtistStatus }[];
    conflict: boolean;
}

// An item of GET /me/sessions: where the user is signed in.
export interface Session {
    id: string;
    client: 'Site' | 'Extension' | 'Dev' | null;
    userAgent: string | null;
    startedAt: string;
    lastActiveAt: string;
    current: boolean;
}

export interface Stats {
    works: Record<WorkStatus, number>;
    artists: Record<ArtistStatus, number>;
}
// GET /me/stats/overview: works added per local day (by status), top artists by works in my library.
export interface StatsOverview {
    firstAddedAt: string | null;
    lastAddedAt: string | null;
    days: { date: string; liked: number; queued: number; disliked: number }[];
    topArtists: {
        id: string;
        displayName: string;
        handle: string | null;
        avatarUrl: string | null;
        profileUrl: string;
        status: ArtistStatus | null;
        works: number;
        liked: number;
    }[];
    // Saved copies by platform (a merged work counts once for each of its copies).
    sources: { platform: string; works: number }[];
    // Works (tiles) by the set of platforms they are saved from; merged: those of more than one copy.
    combinations: { platforms: string[]; works: number; merged: number }[];
}

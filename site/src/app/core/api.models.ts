export type WorkStatus = 'Queued' | 'Liked' | 'Disliked';
export type ArtistStatus = 'Queued' | 'Watching' | 'Seen';

export const WORK_STATUSES: readonly WorkStatus[] = ['Liked', 'Queued', 'Disliked'];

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
    status: WorkStatus;
    addedAt: string;
    artist: {
        id: string;
        displayName: string;
        handle: string | null;
        profileUrl: string;
        avatarUrl: string | null;
        status: ArtistStatus | null;
    };
}

export interface Stats {
    works: Record<WorkStatus, number>;
    artists: Record<ArtistStatus, number>;
}
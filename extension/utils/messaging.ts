import { defineExtensionMessaging } from '@webext-core/messaging';
import type { WorkPayload } from '@/utils/pixiv/api';
import type { ArtistStatus, Platform, WorkSort, WorkStatus } from '@/utils/types';
import type { AuthUser } from '@/utils/auth';

export interface SaveWorkResult {
    workId: string;
    artistId: string;
    status: WorkStatus;
    isNew: boolean;
    artistStatus: ArtistStatus | null;
}

export interface WorkListItem {
    id: string;
    externalId: string;
    url: string;
    status: WorkStatus;
}

export interface WorkPage {
    items: WorkListItem[];
    totalCount: number;
}

export interface LookupWorkResult {
    work: { workId: string; status: WorkStatus } | null;
    artist: { artistId: string; status: ArtistStatus } | null;
}

export interface AddArtistResult { 
    artistId: string;
    profileId: string;
    status: ArtistStatus;
    isNew: boolean;
}

export interface LookupLibraryResult {
    works: Record<string, { workId: string; status: WorkStatus }>;
    artists: Record<string, { artistId: string; status: ArtistStatus }>;
}

// GET /me/stats: the library's counts by status (the popup's summary).
export interface LibraryStats {
    works: Record<WorkStatus, number>;
    artists: Record<ArtistStatus, number>;
}

export interface ImportCounts { added: number; updated: number; unchanged: number; skipped: number }
export interface ImportResult { dryRun: boolean; works: ImportCounts; artists: ImportCounts }

interface ProtocolMap {
    listWorks(data: { platform: Platform; status?: WorkStatus; sort?: WorkSort; pageSize?: number }): WorkPage;
    saveWork(data: { work: WorkPayload; status?: WorkStatus }): SaveWorkResult;
    lookupWork(data: { platform: Platform, externalId: string; artistExternalId: string }): LookupWorkResult;
    updateWorkStatus(data: { workId: string, status: WorkStatus }): { newStatus: WorkStatus };
    deleteWork(data: { workId: string }): void;

    addArtist(data: { platform: Platform; artist: WorkPayload['artist']; status?: ArtistStatus }): AddArtistResult;
    updateArtistStatus(data: { artistId: string; status: ArtistStatus }): { newStatus: ArtistStatus };
    deleteArtist(data: { artistId: string }): void;
    
    lookupLibrary(data: { platform: Platform; works: string[]; artists: string[] }): LookupLibraryResult;

    // POST /me/import with a file in the export format (Import from Pixiv). dryRun: the preview, nothing saved.
    importLibrary(data: { file: unknown; dryRun: boolean }): ImportResult;

    getStats(): LibraryStats;

    getUser(): AuthUser | null;
    signIn(): AuthUser;
    signOut(): void;

    // Opens a site page in a new tab, signed in as the extension's user when possible (background.ts).
    openSite(data: { url: string }): void;
}

export const { sendMessage, onMessage } = defineExtensionMessaging<ProtocolMap>();


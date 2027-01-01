import { defineExtensionMessaging } from '@webext-core/messaging';
import { storage } from 'wxt/utils/storage';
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

// The last counts and whose they are: the popup shows them at once while the new ones load. Dropped on sign-out.
export const statsCacheItem = storage.defineItem<{ email: string; stats: LibraryStats }>('local:statsCache');

// GET /works/find: a work of my library by its link (Report duplicate). sources: every copy of its merged work (the
// main first; one when not merged).
export interface FoundWork {
    id: string;
    platform: Platform;
    url: string;
    title: string | null;
    thumbnailUrl: string | null;
    status: WorkStatus;
    artist?: { displayName: string };
    sources: { id: string; platform: Platform; url: string; status: WorkStatus }[];
}

export type FindWorkResult =
    | { kind: 'found'; work: FoundWork }
    // notLink: not a Pixiv artwork or X post link; notSaved: not in my library.
    | { kind: 'notLink' }
    | { kind: 'notSaved' };

// A work of my library whose picture looks like the open work (Confirm Duplicates, docs/duplicates.md step 3).
export interface LookAlike {
    work: FoundWork;
    reason: string;
    distance: number;
}

export interface MergeResult { mergeId: string; groupId: string; conflict: boolean }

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

    // Report duplicate (docs/duplicates.md): find the other copy, merge in my library, undo the merge.
    findWork(data: { url: string }): FindWorkResult;
    // GET /works/look-alikes: my works with the same picture as the open one (its link and thumbnail).
    lookAlikes(data: { url: string; thumbnailUrl?: string }): LookAlike[];
    // POST /works/look-alikes/not-same: false when it could not be remembered (the open work is in no library yet).
    lookAlikeNotSame(data: { url: string; otherId: string }): boolean;
    mergeWorks(data: { workIds: string[] }): MergeResult;
    undoMerge(data: { mergeId: string }): void;
    // POST /works/{id}/split: that copy becomes a work of its own again; undone with undoMerge.
    splitWork(data: { workId: string }): { mergeId: string };

    // POST /me/import with a file in the export format (Import from Pixiv). dryRun: the preview, nothing saved.
    importLibrary(data: { file: unknown; dryRun: boolean }): ImportResult;

    getStats(): LibraryStats;

    getUser(): AuthUser | null;
    // The extension's settings with the account (settings-sync.ts), before the options page shows them.
    syncSettings(): void;
    signIn(): AuthUser;
    signOut(): void;

    // Opens a site page in a new tab, signed in as the extension's user when possible (background.ts).
    openSite(data: { url: string }): void;
}

export const { sendMessage, onMessage } = defineExtensionMessaging<ProtocolMap>();


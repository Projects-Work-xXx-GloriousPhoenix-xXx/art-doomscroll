import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { Artist, ArtistStatus, Category, CategoryCounts, Conflicts, DuplicateAnswer, Duplicates, MergeResult, Work, WorkStatus, WorkInCommon } from './api.models';

// Changes to my library from the Library and Artists pages: the same endpoints the extension uses (docs/api.md).
@Injectable({ providedIn: 'root' })
export class LibraryApi {
    private readonly http = inject(HttpClient);
    private readonly base = environment.apiUrl;

    setWorkStatus(workId: string, status: WorkStatus): Promise<unknown> {
        return firstValueFrom(this.http.patch(`${this.base}/works/${workId}/status`, { status }));
    }

    // Bulk actions: many tiles at once, each a whole merged work. Returns how many changed (or went).
    async setWorkStatuses(workIds: string[], status: WorkStatus): Promise<number> {
        return inBatches(workIds, async (batch) => (await firstValueFrom(this.http.patch<{ updated: number }>(`${this.base}/works/status`, { workIds: batch, status }))).updated);
    }

    async deleteWorks(workIds: string[]): Promise<number> {
        return inBatches(workIds, async (batch) => (await firstValueFrom(this.http.post<{ removed: number }>(`${this.base}/works/delete`, { workIds: batch }))).removed);
    }

    async setArtistStatuses(artistIds: string[], status: ArtistStatus): Promise<number> {
        return inBatches(artistIds, async (batch) => (await firstValueFrom(this.http.patch<{ updated: number }>(`${this.base}/artists/status`, { artistIds: batch, status }))).updated);
    }

    // Their works stay in the library.
    async deleteArtists(artistIds: string[]): Promise<number> {
        return inBatches(artistIds, async (batch) => (await firstValueFrom(this.http.post<{ removed: number }>(`${this.base}/artists/delete`, { artistIds: batch }))).removed);
    }

    // Gives the works a category, or takes it off: by id, or by name (an existing one, else a new one of my own).
    async changeCategory(workIds: string[], change: { categoryId: string } | { name: string }, remove = false): Promise<Category> {
        let category: Category | null = null;
        await inBatches(workIds, async (batch) => {
            const body = { workIds: batch, ...(category ? { categoryId: category.id } : change), remove };
            const res = await firstValueFrom(this.http.post<{ category: Category; updated: number }>(`${this.base}/works/categories`, body));
            category = res.category;
            return res.updated;
        });
        return category!;
    }

    suggestCategories(search: string): Promise<Category[]> {
        return firstValueFrom(this.http.get<Category[]>(`${this.base}/categories/suggest`, { params: { search } }));
    }

    categories(): Promise<CategoryCounts> {
        return firstValueFrom(this.http.get<CategoryCounts>(`${this.base}/categories`));
    }

    // My own only; 409: I have one with that name.
    renameCategory(id: string, name: string): Promise<unknown> {
        return firstValueFrom(this.http.patch(`${this.base}/categories/${id}`, { name }));
    }

    // My own only; its works stay in the library.
    deleteCategory(id: string): Promise<unknown> {
        return firstValueFrom(this.http.delete(`${this.base}/categories/${id}`));
    }

    // A tile is a whole merged work: group removes every source of it.
    deleteWork(workId: string, group = false): Promise<unknown> {
        return firstValueFrom(
            this.http.delete(`${this.base}/works/${workId}`, { params: group ? { group: true } : {} }),
        );
    }

    // A work of my library by its Pixiv, X, Danbooru, ArtStation or DeviantArt link (Report duplicate); 400 not such a link, 404 not in my library.
    findWork(url: string): Promise<Work> {
        return firstValueFrom(this.http.get<Work>(`${this.base}/works/find`, { params: { url } }));
    }

    // Merges in my library only (docs/duplicates.md); mainId: whose thumbnail and title the result shows.
    mergeWorks(workIds: string[], mainWorkId?: string): Promise<MergeResult> {
        return firstValueFrom(this.http.post<MergeResult>(`${this.base}/me/merges/works`, { workIds, mainWorkId }));
    }

    mergeArtists(artistIds: string[], mainArtistId?: string): Promise<MergeResult> {
        return firstValueFrom(
            this.http.post<MergeResult>(`${this.base}/me/merges/artists`, { artistIds, mainArtistId }),
        );
    }

    // Takes one source out of a merged work or artist; undone with undoMerge.
    async splitWork(workId: string): Promise<MergeResult> {
        const res = await firstValueFrom(this.http.post<{ mergeId: string }>(`${this.base}/works/${workId}/split`, {}));
        return { mergeId: res.mergeId, groupId: workId, conflict: false, split: true };
    }

    async splitArtist(artistId: string): Promise<MergeResult> {
        const res = await firstValueFrom(this.http.post<{ mergeId: string }>(`${this.base}/artists/${artistId}/split`, {}));
        return { mergeId: res.mergeId, groupId: artistId, conflict: false, split: true };
    }

    undoMerge(mergeId: string): Promise<unknown> {
        return firstValueFrom(this.http.delete(`${this.base}/me/merges/${mergeId}`));
    }

    // Possible duplicates (docs/duplicates.md): the groups, their number, and the answers (undo: undoMerge if some were
    // merged, then reopenDuplicates).
    duplicates(): Promise<Duplicates> {
        return firstValueFrom(this.http.get<Duplicates>(`${this.base}/me/duplicates`));
    }

    // The number of groups, and the works and artists in pending pairs (merged ones by their main id, as in the lists).
    duplicateCount(): Promise<{ count: number; works: string[]; artists: string[] }> {
        return firstValueFrom(this.http.get<{ count: number; works: string[]; artists: string[] }>(
            `${this.base}/me/duplicates/count`));
    }

    // The works behind "2 works in common" of two artists (ids as duplicates() gives them).
    async worksInCommon(a: string, b: string): Promise<WorkInCommon[]> {
        const url = `${this.base}/me/duplicates/works-in-common`;
        return (await firstValueFrom(this.http.get<{ items: WorkInCommon[] }>(url, { params: { a, b } }))).items;
    }

    // same: merged into one (none, or at least two); apart: the others of the group.
    answerDuplicates(kind: 'Work' | 'Artist', same: string[], apart: string[]): Promise<DuplicateAnswer> {
        return firstValueFrom(this.http.post<DuplicateAnswer>(`${this.base}/me/duplicates/answer`, { kind, same, apart }));
    }

    reopenDuplicates(ids: string[]): Promise<unknown> {
        return firstValueFrom(this.http.post(`${this.base}/me/duplicates/reopen`, { ids }));
    }

    // Works whose picture is gone from its site, until kept or removed (docs/unavailable.md).
    async unavailable(): Promise<Work[]> {
        return (await firstValueFrom(this.http.get<{ works: Work[] }>(`${this.base}/me/unavailable`))).works;
    }

    async unavailableCount(): Promise<number> {
        return (await firstValueFrom(this.http.get<{ count: number }>(`${this.base}/me/unavailable/count`))).count;
    }

    // keep: not asked about again; false takes that back.
    async keepUnavailable(workIds: string[], keep: boolean): Promise<void> {
        await inBatches(workIds, async (batch) => {
            await firstValueFrom(this.http.post(`${this.base}/me/unavailable/keep`, { workIds: batch, keep }));
            return batch.length;
        });
    }

    conflicts(): Promise<Conflicts> {
        return firstValueFrom(this.http.get<Conflicts>(`${this.base}/me/conflicts`));
    }

    // My artists matching a name (the merge picker).
    async searchArtists(search: string): Promise<Artist[]> {
        const page = await firstValueFrom(
            this.http.get<{ items: Artist[] }>(`${this.base}/artists`, { params: { search, pageSize: 8 } }),
        );
        return page.items;
    }

    setArtistStatus(artistId: string, status: ArtistStatus): Promise<unknown> {
        return firstValueFrom(this.http.patch(`${this.base}/artists/${artistId}/status`, { status }));
    }

    // Empty or blank removes the note. Returns the note as saved (trimmed).
    async setArtistNote(artistId: string, note: string): Promise<string | null> {
        const res = await firstValueFrom(
            this.http.patch<{ note: string | null }>(`${this.base}/artists/${artistId}/note`, { note }),
        );
        return res.note;
    }

    // Removes the artist from my artists; their works stay in the library.
    deleteArtist(artistId: string, group = false): Promise<unknown> {
        return firstValueFrom(
            this.http.delete(`${this.base}/artists/${artistId}`, { params: group ? { group: true } : {} }),
        );
    }
}

// The API takes at most 500 ids at once (UpdateArtistStatuses.MaxIds); infinite scroll can select more.
const MAX_IDS = 500;

async function inBatches(ids: string[], send: (batch: string[]) => Promise<number>): Promise<number> {
    let total = 0;
    for (let i = 0; i < ids.length; i += MAX_IDS) total += await send(ids.slice(i, i + MAX_IDS));
    return total;
}

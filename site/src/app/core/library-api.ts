import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { ArtistStatus, WorkStatus } from './api.models';

// Changes to my library from the Library and Artists pages: the same endpoints the extension uses (docs/api.md).
@Injectable({ providedIn: 'root' })
export class LibraryApi {
    private readonly http = inject(HttpClient);
    private readonly base = environment.apiUrl;

    setWorkStatus(workId: string, status: WorkStatus): Promise<unknown> {
        return firstValueFrom(this.http.patch(`${this.base}/works/${workId}/status`, { status }));
    }

    deleteWork(workId: string): Promise<unknown> {
        return firstValueFrom(this.http.delete(`${this.base}/works/${workId}`));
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
    deleteArtist(artistId: string): Promise<unknown> {
        return firstValueFrom(this.http.delete(`${this.base}/artists/${artistId}`));
    }
}

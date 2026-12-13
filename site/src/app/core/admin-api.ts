import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { MediaType, Page } from './api.models';
import { Role } from './auth.service';

// GET /admin/users: a user as the Users page shows it.
export interface AdminUser {
    id: string;
    displayName: string;
    email: string;
    avatarUrl: string | null;
    role: Role;
    createdAt: string;
    workCount: number;
    artistCount: number;
}

// GET /moderation/pairs: a catalog pair with its vote counts (not who voted).
export interface ModerationSide {
    id: string;
    title: string | null;
    subtitle: string | null;
    imageUrl: string | null;
    url: string | null;
    platform: string | null;
    mediaType: MediaType | null;
    links: { platform: string; url: string }[];
}

export type PairState = 'Open' | 'Disputed' | 'Merged' | 'Rejected';

export interface ModerationPair {
    id: string;
    kind: 'Work' | 'Artist';
    state: PairState;
    reported: boolean;
    yes: number;
    no: number;
    createdAt: string;
    decidedAt: string | null;
    // Null: decided by the votes.
    decidedBy: string | null;
    // Merged, and someone said "not the same" since (split it in their library): back in the queue.
    disputedAfterMerge: boolean;
    a: ModerationSide;
    b: ModerationSide;
}

export type ModerationView = 'queue' | 'waiting' | 'decided';
export type ModerationAction = 'merge' | 'reject' | 'undo' | 'reopen' | 'keep';

// Endpoints for the admin (/admin) and moderators (/moderation), docs/api.md: 403 for everyone else.
@Injectable({ providedIn: 'root' })
export class AdminApi {
    private readonly http = inject(HttpClient);
    private readonly base = environment.apiUrl;

    users(search: string, page: number): Promise<Page<AdminUser>> {
        const params: Record<string, string | number> = { page };
        if (search.trim()) params['search'] = search.trim();
        return firstValueFrom(this.http.get<Page<AdminUser>>(`${this.base}/admin/users`, { params }));
    }

    pairs(view: ModerationView, page: number): Promise<Page<ModerationPair>> {
        return firstValueFrom(this.http.get<Page<ModerationPair>>(`${this.base}/moderation/pairs`, { params: { view, page } }));
    }

    async queueCount(): Promise<number> {
        return (await firstValueFrom(this.http.get<{ count: number }>(`${this.base}/moderation/count`))).count;
    }

    // merge, reject (open or disputed), undo (merged → rejected), reopen (rejected → the votes decide), keep (merged and
    // disputed since → stays merged).
    decide(pairId: string, action: ModerationAction): Promise<unknown> {
        return firstValueFrom(this.http.post(`${this.base}/moderation/pairs/${pairId}/${action}`, {}));
    }

    setRole(userId: string, role: Role): Promise<unknown> {
        return firstValueFrom(this.http.patch(`${this.base}/admin/users/${userId}/role`, { role }));
    }
}

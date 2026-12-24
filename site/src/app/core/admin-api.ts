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

// GET /moderation/groups: works (artists) people said are the same, with vote counts (not who voted).
export interface ModerationItem {
    id: string;
    title: string | null;
    subtitle: string | null;
    imageUrl: string | null;
    url: string | null;
    mediaType: MediaType | null;
    links: { platform: string; url: string }[];
}

export interface ModerationGroup {
    id: string;
    kind: 'Work' | 'Artist';
    state: 'Open' | 'Merged' | 'Rejected';
    reported: boolean;
    disputed: boolean;
    // Merged, and someone said "not the same" since (split it in their library): back in the queue.
    disputedAfterMerge: boolean;
    decidedAt: string | null;
    // Null: decided by the votes.
    decidedBy: string | null;
    items: ModerationItem[];
    pairs: { id: string; aId: string; bId: string; yes: number; no: number }[];
}

export type ModerationView = 'queue' | 'waiting' | 'decided';
export type ModerationAction = 'undo' | 'reopen' | 'keep';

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

    moderationGroups(view: ModerationView, page: number): Promise<Page<ModerationGroup>> {
        return firstValueFrom(this.http.get<Page<ModerationGroup>>(`${this.base}/moderation/groups`, { params: { view, page } }));
    }

    async queueCount(): Promise<number> {
        return (await firstValueFrom(this.http.get<{ count: number }>(`${this.base}/moderation/count`))).count;
    }

    // same: merged for everyone (none, or at least two); apart: the others of the group. Returns the pairs decided.
    async decide(kind: 'Work' | 'Artist', same: string[], apart: string[]): Promise<string[]> {
        return (await firstValueFrom(this.http.post<{ decided: string[] }>(`${this.base}/moderation/decide`, { kind, same, apart }))).decided;
    }

    // undo (merged → rejected), reopen (decided → the votes count again; a merge is undone first), keep (merged and
    // disputed since → stays merged).
    decidePairs(action: ModerationAction, ids: string[]): Promise<unknown> {
        return firstValueFrom(this.http.post(`${this.base}/moderation/${action}`, { ids }));
    }

    setRole(userId: string, role: Role): Promise<unknown> {
        return firstValueFrom(this.http.patch(`${this.base}/admin/users/${userId}/role`, { role }));
    }
}

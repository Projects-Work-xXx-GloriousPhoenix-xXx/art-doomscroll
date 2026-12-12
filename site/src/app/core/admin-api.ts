import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { Page } from './api.models';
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

// Endpoints for admins (docs/api.md, /admin): 403 for everyone else.
@Injectable({ providedIn: 'root' })
export class AdminApi {
    private readonly http = inject(HttpClient);
    private readonly base = environment.apiUrl;

    users(search: string, page: number): Promise<Page<AdminUser>> {
        const params: Record<string, string | number> = { page };
        if (search.trim()) params['search'] = search.trim();
        return firstValueFrom(this.http.get<Page<AdminUser>>(`${this.base}/admin/users`, { params }));
    }

    setRole(userId: string, role: Role): Promise<unknown> {
        return firstValueFrom(this.http.patch(`${this.base}/admin/users/${userId}/role`, { role }));
    }
}

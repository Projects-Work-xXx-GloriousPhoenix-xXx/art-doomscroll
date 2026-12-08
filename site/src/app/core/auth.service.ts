import { HttpClient, HttpContext, HttpContextToken, HttpErrorResponse } from '@angular/common/http';
import { inject, Service, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';

export interface Me {
    id: string;
    displayName: string;
    email: string;
    avatarUrl: string | null;
}

interface TokenResponse {
    accessToken: string;
    accessTokenExpiresAt: string;
}

export const SKIP_AUTH = new HttpContextToken<boolean>(() => false);
const REFRESH_LOCK = 'art-doomscroll-refresh';

@Service()
export class AuthService {
    private readonly http = inject(HttpClient);
    private readonly router = inject(Router);

    private accessToken: string | null = null;
    private accessExpiresAt = 0;
    private refreshing: Promise<string | null> | null = null;
    private restoring: Promise<boolean> | null = null;

    readonly user = signal<Me | null>(null);

    async signInWithGoogle(idToken: string): Promise<void> {
        const tokens = await firstValueFrom(
            this.http.post<TokenResponse>(`${environment.apiUrl}/auth/google`, { idToken, cookie: true }, this.authOptions()),
        );
        this.setAccess(tokens);
        await this.loadUser();
    }

    ensureSession(): Promise<boolean> {
        if (this.user()) return Promise.resolve(true);
        this.restoring ??= this.refresh()
            .then(async (token) => {
                if (!token) return false;
                await this.loadUser();
                return true;
            })
            .catch(() => false)
            .finally(() => { this.restoring = null; });
        return this.restoring;
    }

    async getAccessToken(): Promise<string | null> {
        if (this.accessToken && this.accessExpiresAt - Date.now() > 30_000) return this.accessToken;
        return this.refresh();
    }

    refresh(): Promise<string | null> {
        this.refreshing ??= navigator.locks
            .request(REFRESH_LOCK, () => this.doRefresh())
            .finally(() => { this.refreshing = null; });
        return this.refreshing;
    }

    async signOut(): Promise<void> {
        this.clear();
        try {
            await firstValueFrom(this.http.post(`${environment.apiUrl}/auth/logout`, null, this.authOptions()));
        } finally {
            // The sign-in page turns Google's automatic sign-in off for this case (see SignInComponent).
            await this.router.navigateByUrl('/sign-in', { state: { signedOut: true } });
        }
    }

    expire(): void {
        this.clear();
        this.router.navigateByUrl('/sign-in');
    }

    private async doRefresh(): Promise<string | null> {
        try {
            const tokens = await firstValueFrom(
                this.http.post<TokenResponse>(`${environment.apiUrl}/auth/refresh`, null, this.authOptions()),
            );
            this.setAccess(tokens);
            return tokens.accessToken;
        } catch (e) {
            if (e instanceof HttpErrorResponse && e.status === 401) {
                this.clear();
                return null;
            }
            throw e;
        }
    }

    private async loadUser(): Promise<void> {
        this.user.set(await firstValueFrom(this.http.get<Me>(`${environment.apiUrl}/me`)));
    }

    private setAccess(tokens: TokenResponse): void {
        this.accessToken = tokens.accessToken;
        this.accessExpiresAt = Date.parse(tokens.accessTokenExpiresAt);
    }

    private clear(): void {
        this.accessToken = null;
        this.accessExpiresAt = 0;
        this.user.set(null);
    }

    private authOptions() {
        return { withCredentials: true, context: new HttpContext().set(SKIP_AUTH, true) };
    }
}

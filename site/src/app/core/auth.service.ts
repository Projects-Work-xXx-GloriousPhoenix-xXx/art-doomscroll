import { HttpClient, HttpContext, HttpContextToken, HttpErrorResponse } from '@angular/common/http';
import { inject, Service, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { takeHandoffCode } from './handoff';

export interface Me {
    id: string;
    displayName: string;
    email: string;
    avatarUrl: string | null;
    createdAt: string;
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
    // The session was ended from another device (Settings → Sessions there): the refresh said so. The sign-in page
    // then keeps Google's automatic sign-in off and says why, instead of signing straight back in.
    readonly endedRemotely = signal(false);

    // createAccount: false for Google's automatic sign-in, which only signs in to an existing account (a deleted
    // account must not be recreated without a click).
    async signInWithGoogle(idToken: string, createAccount = true): Promise<void> {
        this.endedRemotely.set(false);
        const tokens = await firstValueFrom(
            this.http.post<TokenResponse>(
                `${environment.apiUrl}/auth/google`, { idToken, cookie: true, createAccount }, this.authOptions()),
        );
        this.setAccess(tokens);
        await this.loadUser();
    }

    // A session from the extension's handoff code if the page was opened with one, otherwise from the cookie.
    ensureSession(): Promise<boolean> {
        if (this.user()) return Promise.resolve(true);
        this.restoring ??= this.redeemHandoff()
            .then((token) => token ?? this.refresh())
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

    // After DELETE /me: the server has ended every session and cleared the cookie. Like Sign out, the sign-in page
    // then turns Google's automatic sign-in off.
    async accountDeleted(): Promise<void> {
        this.clear();
        await this.router.navigateByUrl('/sign-in', { state: { signedOut: true } });
    }

    expire(): void {
        this.clear();
        this.router.navigateByUrl('/sign-in');
    }

    // Exchanges the extension's one-time code for this site's own session (access token + refresh cookie), under
    // the same cross-tab lock as refresh, since it replaces the cookie. A failed code (expired, already used) is
    // not an error: the caller falls back to the cookie, then to the sign-in page.
    private async redeemHandoff(): Promise<string | null> {
        const code = takeHandoffCode();
        if (!code) return null;
        return navigator.locks.request(REFRESH_LOCK, async () => {
            try {
                const tokens = await firstValueFrom(
                    this.http.post<TokenResponse>(`${environment.apiUrl}/auth/handoff/redeem`, { code }, this.authOptions()),
                );
                this.setAccess(tokens);
                return tokens.accessToken;
            } catch {
                return null;
            }
        });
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
                if (e.error?.reason === 'signedOutRemotely') this.endedRemotely.set(true);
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

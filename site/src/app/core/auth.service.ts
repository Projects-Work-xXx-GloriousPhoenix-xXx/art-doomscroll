import { HttpClient, HttpContext, HttpContextToken, HttpErrorResponse } from '@angular/common/http';
import { inject, Service, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { takeHandoffCode } from './handoff';

// What a user may do beyond their library (docs/duplicates.md, Roles); in this order, each can do the ones before.
export type Role = 'User' | 'Moderator' | 'Admin';

export interface Me {
    id: string;
    displayName: string;
    email: string;
    avatarUrl: string | null;
    createdAt: string;
    role: Role;
}

interface TokenResponse {
    accessToken: string;
    accessTokenExpiresAt: string;
}

// POST /auth/google refused the sign-in: the account is scheduled for deletion (Settings → Delete account). The
// sign-in page offers to restore it with the same ID token (signInWithGoogle(idToken, true, true)).
export class DeletionScheduledError extends Error {
    constructor(readonly idToken: string, readonly deletionAt: string) {
        super('Account scheduled for deletion');
    }
}

// Why the last session ended without a Sign out here; the sign-in page says so and keeps automatic sign-in off.
export type EndedReason = 'remotely' | 'accountDeleted';

const ROLES: readonly Role[] = ['User', 'Moderator', 'Admin'];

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

    // Whether the signed-in user has at least this role.
    hasRole(role: Role): boolean {
        const mine = this.user()?.role ?? 'User';
        return ROLES.indexOf(mine) >= ROLES.indexOf(role);
    }
    // The session was ended elsewhere: from another device (Settings → Sessions there) or by deleting the account in
    // another tab. The refresh said so. The sign-in page then keeps Google's automatic sign-in off and says why,
    // instead of signing straight back in.
    readonly endedReason = signal<EndedReason | null>(null);

    // createAccount: false for Google's automatic sign-in, which only signs in to an existing account (a deleted
    // account must not be recreated without a click). restore: the user chose to restore an account scheduled for
    // deletion; without it such an account throws DeletionScheduledError.
    async signInWithGoogle(idToken: string, createAccount = true, restore = false): Promise<void> {
        let tokens: TokenResponse;
        try {
            tokens = await firstValueFrom(
                this.http.post<TokenResponse>(`${environment.apiUrl}/auth/google`,
                    { idToken, cookie: true, createAccount, restore }, this.authOptions()),
            );
        } catch (e) {
            if (e instanceof HttpErrorResponse && e.status === 403 && e.error?.reason === 'deletionScheduled') {
                throw new DeletionScheduledError(idToken, e.error.deletionAt);
            }
            throw e;
        }
        this.endedReason.set(null);
        this.setAccess(tokens);
        await this.loadUser();
    }

    // Restore after a redirect sign-in (iPhone, iPad): the API kept the ID token in a short-lived cookie
    // (POST /auth/google/redirect), so the request carries none.
    async restoreAfterRedirect(): Promise<void> {
        const tokens = await firstValueFrom(
            this.http.post<TokenResponse>(`${environment.apiUrl}/auth/google/restore`, null, this.authOptions()),
        );
        this.endedReason.set(null);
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

    // After DELETE /me: the account is scheduled for deletion, the server has ended every session and cleared the
    // cookie. Like Sign out, the sign-in page then turns Google's automatic sign-in off, and it shows the date.
    async accountDeleted(deletionAt: string): Promise<void> {
        this.clear();
        await this.router.navigateByUrl('/sign-in', { state: { signedOut: true, deletionAt } });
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
                if (e.error?.reason === 'signedOutRemotely') this.endedReason.set('remotely');
                if (e.error?.reason === 'accountDeleted') this.endedReason.set('accountDeleted');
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

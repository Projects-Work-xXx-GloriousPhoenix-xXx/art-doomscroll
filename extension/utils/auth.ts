import { browser } from 'wxt/browser';
import { storage } from 'wxt/utils/storage';
import { NotSignedInError, ApiError } from '@/utils/errors';

const API_URL = import.meta.env.WXT_API_URL;
const GOOGLE_CLIENT_ID = import.meta.env.WXT_GOOGLE_CLIENT_ID;

interface Tokens {
    accessToken: string;
    accessTokenExpiresAt: string;
    refreshToken: string;
}

export interface AuthUser {
    name: string;
    email: string;
    picture?: string;
}

interface Session {
    tokens: Tokens;
    user: AuthUser;
}

const sessionItem = storage.defineItem<Session>('local:session');

// For silent sign-in (below). Kept across sessions: the last account's email, sent as login_hint so prompt=none
// works with several Google accounts in the browser, and whether the user signed out on purpose.
const lastAccountItem = storage.defineItem<string>('local:lastAccount');
const signedOutByUserItem = storage.defineItem<boolean>('local:signedOutByUser', { fallback: false });
// When the last silent attempt failed; session storage, so a browser restart allows a new attempt at once.
const silentFailedAtItem = storage.defineItem<number>('session:silentSignInFailedAt');
const SILENT_RETRY_MS = 10 * 60_000;

// Sign-in from the popup's button: Google's account chooser.
export async function signIn(): Promise<AuthUser> {
    return googleSignIn(true);
}

let silentSignIn: Promise<AuthUser | null> | null = null;

// Automatic sign-in without any window: works when the browser is signed in to Google with an account that has
// signed in to the extension before (the consent is per OAuth client, so the very first sign-in is interactive).
// Not after an explicit Sign out (it would undo it), and after a failure not again for 10 minutes: every Pixiv
// page load asks for the user. Concurrent callers share one attempt. Null when it did not work.
export function trySilentSignIn(): Promise<AuthUser | null> {
    silentSignIn ??= (async () => {
        if (await signedOutByUserItem.getValue()) return null;
        const failedAt = await silentFailedAtItem.getValue();
        if (failedAt && Date.now() - failedAt < SILENT_RETRY_MS) return null;

        try {
            return await googleSignIn(false);
        } catch {
            await silentFailedAtItem.setValue(Date.now());
            return null;
        }
    })().finally(() => { silentSignIn = null; });
    return silentSignIn;
}

async function googleSignIn(interactive: boolean): Promise<AuthUser> {
    const nonce = crypto.randomUUID();
    const params = new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        response_type: 'id_token',
        redirect_uri: browser.identity.getRedirectURL(),
        scope: 'openid email profile',
        nonce,
        // none: answer without showing anything, or return an error (no Google session, several accounts and no
        // hint, consent needed).
        prompt: interactive ? 'select_account' : 'none',
    });
    const lastAccount = await lastAccountItem.getValue();
    if (!interactive && lastAccount) params.set('login_hint', lastAccount);
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = params.toString();

    const resultUrl = await browser.identity.launchWebAuthFlow({
        url: url.toString(),
        interactive,
        // Non-interactive: a hidden flow; give Google's page time to redirect instead of failing on its first load.
        // Chrome only: Firefox has no such options and rejects unknown properties (it waits for the redirect anyway).
        ...(interactive || import.meta.env.FIREFOX
            ? {}
            : { abortOnLoadForNonInteractive: false, timeoutMsForNonInteractive: 5000 }),
    });
    if (!resultUrl) throw new Error('Sign-in cancelled');

    const result = new URLSearchParams(new URL(resultUrl).hash.slice(1));
    const error = result.get('error');
    if (error) throw new Error(`Google sign-in failed: ${error}`);
    const idToken = result.get('id_token');
    if (!idToken) throw new Error('No id_token in response');

    const claims = decodeJwtPayload(idToken);
    if (claims.nonce !== nonce) throw new Error('Nonce mismatch');

    const res = await fetch(`${API_URL}/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
    });
    if (!res.ok) throw new ApiError(res.status, await res.text());

    const user: AuthUser = { name: claims.name ?? claims.email, email: claims.email, picture: claims.picture };
    await sessionItem.setValue({ tokens: await res.json(), user });
    await lastAccountItem.setValue(user.email);
    await signedOutByUserItem.removeValue();
    await silentFailedAtItem.removeValue();
    return user;
}

function decodeJwtPayload(jwt: string): Record<string, any> {
    const payload = jwt.split('.')[1];
    if (!payload) throw new Error('Malformed JWT');

    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
}

let refreshing: Promise<Tokens | null> | null = null;

function refresh(): Promise<Tokens | null> {
    refreshing ??= doRefresh().finally(() => { refreshing = null; });
    return refreshing;
}

async function doRefresh(): Promise<Tokens | null> {
    const session = await sessionItem.getValue();
    if (!session) return null;

    const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.tokens.refreshToken }),
    });

    if (res.status === 401) {
        await sessionItem.removeValue();
        return null;
    }
    if (!res.ok) throw new ApiError(res.status, await res.text());

    const tokens: Tokens = await res.json();
    await sessionItem.setValue({ ...session, tokens });
    return tokens;
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
    let res = await send(path, init, await getAccessToken());

    if (res.status === 401) {
        const tokens = await refresh();
        if (!tokens) throw new NotSignedInError();
        res = await send(path, init, tokens.accessToken);
    }

    if (!res.ok) throw new ApiError(res.status, await res.text());
    return res;
}

async function getAccessToken(): Promise<string> {
    const session = await sessionItem.getValue();
    if (!session) throw new NotSignedInError();

    const expiresIn = Date.parse(session.tokens.accessTokenExpiresAt) - Date.now();
    if (expiresIn > 30_000) return session.tokens.accessToken;

    const tokens = await refresh();
    if (!tokens) throw new NotSignedInError();
    return tokens.accessToken;
}

function send(path: string, init: RequestInit, token: string): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    return fetch(`${API_URL}${path}`, { ...init, headers });
}

// Sign out from the popup: also turns silent sign-in off until the next sign-in with the button.
// (A session that ends by itself, a failed refresh, leaves silent sign-in on.)
export async function signOut(): Promise<void> {
    const session = await sessionItem.getValue();
    await signedOutByUserItem.setValue(true);
    await sessionItem.removeValue();
    if (!session) return;

    await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: session.tokens.refreshToken }),
    }).catch(() => {});
}

export async function getUser(): Promise<AuthUser | null> {
    return (await sessionItem.getValue())?.user ?? null;
}
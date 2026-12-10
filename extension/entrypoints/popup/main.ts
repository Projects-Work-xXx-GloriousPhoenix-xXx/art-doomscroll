import './style.css';
import { sendMessage } from '@/utils/messaging';
import { getAuthState, watchAuthState, type AuthState } from '@/utils/auth';
import { libraryUrl } from '@/utils/site';

type View = { kind: 'loading' } | AuthState;

const app = document.querySelector<HTMLElement>('#app')!;

// Ticks once a second while a sign-in is under way, for the elapsed time.
let ticker: ReturnType<typeof setInterval> | undefined;
// A failure this popup saw itself (its signIn message rejected): shown even if storage has no message for it.
let localError: string | undefined;

// The view follows storage (watchAuthState): the popup that starts a sign-in is usually closed when Google's window
// takes focus, and the one opened later must still show that the sign-in is going on.
function render(view: View): void {
    clearInterval(ticker);
    ticker = undefined;

    switch (view.kind) {
        case 'loading':
            app.replaceChildren(text('p', 'Loading…', 'muted'));
            break;

        case 'signedOut':
            app.replaceChildren(
                ...(view.error ?? localError ? [text('p', (view.error ?? localError)!, 'error')] : []),
                button('Sign in with Google', onSignIn),
            );
            break;

        case 'signingIn': {
            const b = button('Signing in…', () => {});
            b.disabled = true;
            const hint = text('p', '', 'muted');
            const update = () => { hint.textContent = signingInHint(view.phase, view.startedAt); };
            update();
            ticker = setInterval(update, 1000);
            app.replaceChildren(b, hint);
            break;
        }

        case 'signedIn': {
            const { user } = view;
            const profile = document.createElement('div');
            profile.className = 'profile';

            if (user.picture) {
                const img = document.createElement('img');
                img.src = user.picture;
                img.alt = '';
                img.referrerPolicy = 'no-referrer';
                profile.append(img);
            }

            const info = document.createElement('div');

            const name = text('div', '', 'name');
            name.title = user.name;

            const email = text('div', '', 'muted');
            email.title = user.email;

            info.append(name, email);
            profile.append(info);

            const library = button('Open library', openLibrary);
            library.className = 'primary';
            // Opens Pixiv with the fragment the content script answers with the import dialog (pixiv-import.ts).
            const importButton = button('Import from Pixiv', () => {
                void browser.tabs.create({ url: 'https://www.pixiv.net/#art-doomscroll-import' });
                window.close();
            });
            importButton.title = 'Your Pixiv bookmarks and followed artists into the library';
            app.replaceChildren(profile, library, importButton, button('Sign out', onSignOut));

            fitMiddle(name, user.name);
            fitEmail(email, user.email);
            break;
        }
    }
}

function signingInHint(phase: 'google' | 'server', startedAt: number): string {
    if (phase === 'google') return 'Continue in the Google window.';
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    // The API answers in a second or two when it is running; longer means Render is starting it.
    return seconds < 3
        ? 'Signing in to art-doomscroll…'
        : `Starting the server, this can take up to a minute after a pause (${formatElapsed(seconds)})…`;
}

// 42 s, 1 m 40 s.
function formatElapsed(seconds: number): string {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m === 0 ? `${s} s` : `${m} m ${s} s`;
}

async function onSignIn(): Promise<void> {
    localError = undefined;
    render({ kind: 'signingIn', phase: 'google', startedAt: Date.now() });
    try {
        await sendMessage('signIn');
    } catch (e) {
        localError = e instanceof Error ? e.message : String(e);
    }
    render(await getAuthState());
}

// Opens the site's library in a new tab, signed in as this user (the background adds a handoff code), and closes
// the popup once the tab is there.
async function openLibrary(): Promise<void> {
    try {
        await sendMessage('openSite', { url: libraryUrl() });
    } finally {
        window.close();
    }
}

async function onSignOut(): Promise<void> {
    await sendMessage('signOut');
}

function text(tag: string, content: string, className?: string): HTMLElement {
    const el = document.createElement(tag);
    el.textContent = content;
    if (className) el.className = className;
    return el;
}

function button(label: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
}

function fitMiddle(el: HTMLElement, text: string, suffix = '', tail = 3): void {
    const chars = [...text];
    const build = (head: number) =>
        chars.slice(0, head).join('') + '…' + chars.slice(-tail).join('') + suffix;

    el.textContent = text + suffix;
    if (el.scrollWidth <= el.clientWidth) return;
    if (chars.length <= tail + 1) return;

    let lo = 1;
    let hi = chars.length - tail - 1;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        el.textContent = build(mid);
        if (el.scrollWidth <= el.clientWidth) lo = mid;
        else hi = mid - 1;
    }
    el.textContent = build(lo);
}

function fitEmail(el: HTMLElement, email: string): void {
    const at = email.lastIndexOf('@');
    if (at < 0) fitMiddle(el, email);
    else fitMiddle(el, email.slice(0, at), email.slice(at));
}

render({ kind: 'loading' });
watchAuthState(render);
getAuthState().then(render, e => render({ kind: 'signedOut', error: e instanceof Error ? e.message : String(e) }));
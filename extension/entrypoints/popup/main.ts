import { icon } from '@/utils/icons';
import './style.css';
import { sendMessage, statsCacheItem, type LibraryStats } from '@/utils/messaging';
import { getAuthState, watchAuthState, type AuthState, type AuthUser } from '@/utils/auth';
import { SUPPORT_URL, libraryUrl } from '@/utils/site';
import { requestAccess, siteName, sitesWithoutAccess } from '@/utils/site-access';
import { availableUpdate, dismissUpdate, type AvailableUpdate } from '@/utils/update-check';

type View = { kind: 'loading' } | AuthState;

const app = document.querySelector<HTMLElement>('#app')!;
// The header's right end (the avatar) and the footer (email, Sign out): shown only when signed in.
const avatarSlot = document.querySelector<HTMLElement>('#avatar')!;
const footer = document.querySelector<HTMLElement>('#footer')!;

// A newer version on GitHub: a bar above everything, whether signed in or not.
void availableUpdate().then((update) => { if (update) showUpdate(update); });

// Sites where Firefox keeps the panel off: a bar with Allow.
void sitesWithoutAccess().then((origins) => { if (origins.length) showAccess(origins); });

function showAccess(origins: string[]): void {
    const bar = document.querySelector<HTMLElement>('#access')!;
    const allow = button('Allow', () => {
        // The popup closes when Firefox asks; if it stays, the bar goes once allowed.
        void requestAccess(origins).then((granted) => { if (granted) bar.hidden = true; });
    });
    allow.className = 'primary small';
    const words = document.createElement('div');
    words.className = 'update-text';
    words.append(
        text('strong', 'The panel is off on some sites'),
        text('span', `Firefox needs your permission for ${origins.map(siteName).join(', ')}. Then reload the page.`, 'muted'),
    );
    bar.replaceChildren(words, allow);
    bar.hidden = false;
}

function showUpdate(update: AvailableUpdate): void {
    const bar = document.querySelector<HTMLElement>('#update')!;
    const firefox = navigator.userAgent.includes('Firefox/');
    const title = text('strong', `Version ${update.version} is out`);
    const how = text('span', firefox
        ? 'Firefox installs it by itself within a day, or open the new .xpi now.'
        : 'Unzip it over the same folder, then press Reload on the extensions page.', 'muted');
    const download = button('Download', () => {
        void browser.tabs.create({ url: update.url });
        window.close();
    });
    download.className = 'primary small';
    download.title = 'Open the release on GitHub';
    const close = button('', () => {
        void dismissUpdate(update.version);
        bar.hidden = true;
    });
    close.append(icon('cross', 14));
    close.className = 'icon-button close';
    close.title = 'Hide until the next version';
    close.setAttribute('aria-label', 'Hide');
    const words = document.createElement('div');
    words.className = 'update-text';
    words.append(title, how);
    bar.replaceChildren(words, download, close);
    bar.hidden = false;
}

document.querySelector('#settings')!.addEventListener('click', () => {
    void browser.runtime.openOptionsPage();
    window.close();
});

// Ticks once a second while a sign-in is under way, for the elapsed time.
let ticker: ReturnType<typeof setInterval> | undefined;
// A failure this popup saw itself (its signIn message rejected): shown even if storage has no message for it.
let localError: string | undefined;
// The library's counts, asked once per popup (render runs again on every auth state change).
let stats: Promise<LibraryStats> | undefined;

// The view follows storage (watchAuthState): the popup that starts a sign-in is usually closed when Google's window
// takes focus, and the one opened later must still show that the sign-in is going on.
function render(view: View): void {
    clearInterval(ticker);
    ticker = undefined;
    avatarSlot.replaceChildren();
    avatarSlot.hidden = true;
    footer.replaceChildren();
    footer.hidden = true;

    switch (view.kind) {
        case 'loading':
            app.replaceChildren(text('p', 'Loading…', 'muted'));
            break;

        case 'signedOut':
            stats = undefined;
            app.replaceChildren(
                ...(view.error ?? localError ? [text('p', (view.error ?? localError)!, 'error')] : []),
                googleButton('Sign in with Google', onSignIn),
            );
            break;

        case 'signingIn': {
            const b = googleButton('Signing in…', () => {});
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

            avatarSlot.append(avatar(user));
            avatarSlot.title = `${user.name}\n${user.email}`;
            avatarSlot.hidden = false;

            const library = button('Open library', openLibrary);
            library.className = 'primary';
            app.replaceChildren(counts(view.user), library, importRow(), supportLink());

            const email = text('span', '', 'email');
            email.title = user.email;
            const signOut = button('Sign out', onSignOut);
            signOut.className = 'outline';
            signOut.title = 'Sign out of Art Doomscroll in this browser';
            footer.append(email, signOut);
            footer.hidden = false;
            fitEmail(email, user.email);
            break;
        }
    }
}

// "Import": one button; a click opens the list of platforms under it (more will come). Each opens the platform with
// the fragment its content script answers with the import dialog (pixiv-import.ts, x-import.ts, danbooru-import.ts,
// artstation-import.ts, deviantart-import.ts). ArtStation's home page keeps the fragment only with its own query (it redirects / to it).
const IMPORT_SOURCES = [
    { label: 'From Pixiv', platform: 'Pixiv', url: 'https://www.pixiv.net/#art-doomscroll-import',
        title: 'Your Pixiv bookmarks and followed artists into the library' },
    { label: 'From X', platform: 'X', url: 'https://x.com/i/history/likes#art-doomscroll-import',
        title: 'Your X likes, bookmarks and followed accounts into the library' },
    { label: 'From Danbooru', platform: 'Danbooru', url: 'https://danbooru.donmai.us/posts#art-doomscroll-import',
        title: 'Your Danbooru favorites into the library' },
    { label: 'From ArtStation', platform: 'ArtStation',
        url: 'https://www.artstation.com/?sort_by=community&dimension=all#art-doomscroll-import',
        title: 'Your ArtStation likes and followed artists into the library' },
    { label: 'From DeviantArt', platform: 'DeviantArt', url: 'https://www.deviantart.com/#art-doomscroll-import',
        title: 'Your DeviantArt favourites and watched artists into the library' },
];

// A quiet link under Import: the donation jar in a new tab.
function supportLink(): HTMLElement {
    const link = document.createElement('a');
    link.className = 'support';
    link.href = SUPPORT_URL;
    link.textContent = '♥ Support Art Doomscroll';
    link.title = 'A donation through monobank (any card, Apple Pay, Google Pay)';
    link.addEventListener('click', (e) => {
        e.preventDefault();
        void browser.tabs.create({ url: SUPPORT_URL });
        window.close();
    });
    return link;
}

function importRow(): HTMLElement {
    const box = document.createElement('div');
    box.className = 'import';
    const toggle = button('Import', () => {
        list.hidden = !list.hidden;
        toggle.setAttribute('aria-expanded', String(!list.hidden));
    });
    toggle.setAttribute('aria-expanded', 'false');
    toggle.title = 'Bring in what you saved on Pixiv, X, Danbooru, ArtStation or DeviantArt';
    const list = document.createElement('div');
    list.className = 'import-list';
    list.hidden = true;
    for (const source of IMPORT_SOURCES) {
        const item = button(source.label, () => {
            void browser.tabs.create({ url: source.url });
            window.close();
        });
        item.title = source.title;
        item.prepend(platformIcon(source.platform));
        list.append(item);
    }
    box.append(toggle, list);
    return box;
}

// One-path logos on a 24×24 box (X; ArtStation and DeviantArt from Simple Icons, CC0), the same as on the site.
const LOGOS: Record<string, string> = {
    X: 'M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z',
    ArtStation: 'M0 17.723l2.027 3.505h.001a2.424 2.424 0 0 0 2.164 1.333h13.457l-2.792-4.838H0zm24 .025c0-.484-.143-.935-.388-1.314L15.728 2.728a2.424 2.424 0 0 0-2.142-1.289H9.419L21.598 22.54l1.92-3.325c.378-.637.482-.919.482-1.467zm-11.129-3.462L7.428 4.858l-5.444 9.428h10.887z',
    DeviantArt: 'M19.207 4.794l.23-.43V0H15.07l-.436.44-2.058 3.925-.646.436H4.58v5.993h4.04l.36.436-4.175 7.98-.24.43V24H8.93l.436-.44 2.07-3.925.644-.436h7.35v-5.993h-4.05l-.36-.438 4.186-7.977z',
};

// A platform's round icon, as on the site (shared/source-icons): P on Pixiv blue, the X logo on black, a box on
// Danbooru's dark blue, ArtStation's logo in its cyan and DeviantArt's in its green, both on near-black.
function platformIcon(platform: string): HTMLElement {
    const icon = document.createElement('span');
    icon.className = 'platform';
    icon.dataset.platform = platform;
    const logo = LOGOS[platform];
    if (logo) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('width', '10');
        svg.setAttribute('height', '10');
        svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('fill', 'currentColor');
        path.setAttribute('d', logo);
        svg.append(path);
        icon.append(svg);
    } else if (platform === 'Danbooru') {
        // Danbooru's mark, a box (drawn here, not copied): front, top and right faces.
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 16 16');
        svg.setAttribute('width', '12');
        svg.setAttribute('height', '12');
        svg.setAttribute('aria-hidden', 'true');
        const faces: [string, string][] = [
            ['#a27a55', 'M2.5 6h8v8h-8z'],
            ['#8a6545', 'M2.5 6l3-3.5h8l-3 3.5z'],
            ['#6f4f34', 'M10.5 6l3-3.5v8l-3 3.5z'],
        ];
        for (const [fill, d] of faces) {
            const path = document.createElementNS(ns, 'path');
            path.setAttribute('fill', fill);
            path.setAttribute('stroke', '#2a1a0e');
            path.setAttribute('stroke-width', '1');
            path.setAttribute('stroke-linejoin', 'round');
            path.setAttribute('d', d);
            svg.append(path);
        }
        icon.append(svg);
    } else {
        icon.textContent = platform.charAt(0);
    }
    return icon;
}

// Liked, Later and Artists: the last known counts at once (statsCacheItem), then the current ones when GET /me/stats
// answers (up to a minute while Render starts the API). If it fails, the last ones stay; with none the row goes away
// (the popup works without it).
function counts(user: AuthUser): HTMLElement {
    const row = document.createElement('div');
    row.className = 'counts';
    const cell = (label: string) => {
        const box = document.createElement('div');
        const value = text('b', '–');
        box.append(value, text('span', label));
        row.append(box);
        return value;
    };
    const liked = cell('Liked');
    const later = cell('Later');
    const artists = cell('Artists');
    const show = (s: LibraryStats) => {
        showCount(liked, s.works.Liked);
        showCount(later, s.works.Queued);
        showCount(artists, Object.values(s.artists).reduce((a, b) => a + b, 0));
    };
    let fresh = false;
    const cached = statsCacheItem.getValue().then((c) => {
        if (c?.email !== user.email) return false;
        if (!fresh) show(c.stats);
        return true;
    }, () => false);
    stats ??= sendMessage('getStats');
    stats.then(
        s => {
            fresh = true;
            show(s);
        },
        async () => {
            stats = undefined;
            if (!(await cached)) row.remove();
        },
    );
    return row;
}

// Whole up to 9999, then four significant digits with K, M, B (12345 → 12.35K, 1234567 → 1.235M), so a big
// library still fits the cell; the exact number is in the tooltip. As the site's compactCount pipe.
const COMPACT = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 4 });

function showCount(el: HTMLElement, n: number) {
    el.textContent = n < 10_000 ? String(n) : COMPACT.format(n);
    el.title = n < 10_000 ? '' : n.toLocaleString();
}

function avatar(user: AuthUser): HTMLElement {
    if (user.picture) {
        const img = document.createElement('img');
        img.src = user.picture;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        return img;
    }
    return text('span', [...user.name.trim()][0]?.toUpperCase() ?? '?');
}

// Google's button style: white, the G mark, then the label.
function googleButton(label: string, onClick: () => void): HTMLButtonElement {
    const b = button('', onClick);
    b.className = 'google';
    b.innerHTML = GOOGLE_G;
    b.append(label);
    return b;
}

// Google's "G" in its four colors (a fixed string, no user input).
const GOOGLE_G = '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">'
    + '<path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.2C12.5 13.6 17.8 9.5 24 9.5z"/>'
    + '<path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 2.9-2.2 5.4-4.7 7.1l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.5z"/>'
    + '<path fill="#FBBC05" d="M10.6 28.5c-.5-1.4-.8-2.9-.8-4.5s.3-3.1.8-4.5l-7.9-6.2C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.2z"/>'
    + '<path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.2 0-11.5-4.1-13.4-9.8l-7.9 6.2C6.6 42.6 14.6 48 24 48z"/>'
    + '</svg>';

function signingInHint(phase: 'google' | 'server', startedAt: number): string {
    if (phase === 'google') return 'Continue in the Google window.';
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    // The API answers in a second or two when it is running; longer means Render is starting it.
    return seconds < 3
        ? 'Signing in to Art Doomscroll…'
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
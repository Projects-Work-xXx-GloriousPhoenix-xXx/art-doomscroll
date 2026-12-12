// Notifications in the top right corner for saves that the panel does not show: the site's own buttons (facade) on
// a work or an artist that is not the open one, e.g. a Like in X's home feed. "♥ Liked", "⏱ Queued",
// "★ Now following" with the work's thumbnail or the artist's avatar and name. Own shadow root, like quick buttons.
// "undone": the site's action was taken back (an unlike); the library keeps what it had, and the toast says so.
import type { ArtistStatus, WorkStatus } from '@/utils/types';
import styles from './toast.css?inline';

export type ToastInput =
    | { kind: 'work'; status: WorkStatus; changed: boolean; title?: string; subtitle?: string; imageUrl?: string }
    | { kind: 'artist'; status: ArtistStatus; changed: boolean; title?: string; subtitle?: string; imageUrl?: string }
    | { kind: 'error'; title: string; subtitle?: string }
    | { kind: 'undone'; icon: string; heading: string; avatar?: boolean; title?: string; subtitle?: string; imageUrl?: string };

const SHOW_MS = 3500;
const MAX_TOASTS = 3;

const WORK_TEXT: Record<WorkStatus, [string, string]> = {
    Liked: ['♥', 'Liked'],
    Queued: ['⏱', 'Queued'],
    Disliked: ['✕', 'Disliked'],
};
const ARTIST_TEXT: Record<ArtistStatus, [string, string]> = {
    Watching: ['★', 'Now following'],
    Queued: ['⏱', 'Artist queued'],
    Seen: ['✓', 'Seen'],
};

let stack: HTMLElement | null = null;

function container(): HTMLElement {
    if (stack?.isConnected) return stack;
    const host = document.createElement('div');
    host.setAttribute('data-ad-toasts', '');
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = styles;
    stack = document.createElement('div');
    stack.className = 'stack';
    shadow.append(style, stack);
    document.documentElement.append(host);
    return stack;
}

export function showToast(input: ToastInput) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');

    let icon: string;
    let heading: string;
    if (input.kind === 'error') {
        toast.dataset.status = 'error';
        icon = '⚠';
        heading = input.title;
    } else if (input.kind === 'undone') {
        toast.dataset.status = 'undone';
        ({ icon, heading } = input);
    } else {
        toast.dataset.status = input.status;
        [icon, heading] = input.kind === 'work' ? WORK_TEXT[input.status] : ARTIST_TEXT[input.status];
        // Saved before with this status (a bookmark on a liked work): say so instead of a change.
        if (!input.changed) heading = `Already in library · ${input.kind === 'work' ? input.status : heading}`;
    }

    if (input.kind !== 'error' && input.imageUrl) {
        const img = document.createElement('img');
        const avatar = input.kind === 'artist' || (input.kind === 'undone' && input.avatar);
        img.className = avatar ? 'image avatar' : 'image';
        img.src = input.imageUrl;
        img.alt = '';
        img.referrerPolicy = 'origin';
        img.addEventListener('error', () => img.remove());
        toast.append(img);
    }

    const iconEl = document.createElement('span');
    iconEl.className = 'icon';
    iconEl.textContent = icon;

    const text = document.createElement('div');
    text.className = 'text';
    const head = document.createElement('div');
    head.className = 'heading';
    head.append(iconEl, ` ${heading}`);
    text.append(head);
    const line = input.kind === 'error' ? input.subtitle : input.title;
    if (line) {
        const el = document.createElement('div');
        el.className = 'line';
        el.textContent = line;
        el.title = line;
        text.append(el);
    }
    if (input.kind !== 'error' && input.subtitle) {
        const el = document.createElement('div');
        el.className = 'sub';
        el.textContent = input.subtitle;
        text.append(el);
    }
    toast.append(text);

    const list = container();
    list.prepend(toast);
    while (list.children.length > MAX_TOASTS) list.lastElementChild?.remove();

    let timer = setTimeout(() => dismiss(toast), SHOW_MS);
    toast.addEventListener('mouseenter', () => clearTimeout(timer));
    toast.addEventListener('mouseleave', () => { timer = setTimeout(() => dismiss(toast), SHOW_MS / 2); });
    toast.addEventListener('click', () => dismiss(toast));
}

function dismiss(toast: HTMLElement) {
    if (!toast.isConnected || toast.classList.contains('leaving')) return;
    toast.classList.add('leaving');
    setTimeout(() => toast.remove(), 200);
}

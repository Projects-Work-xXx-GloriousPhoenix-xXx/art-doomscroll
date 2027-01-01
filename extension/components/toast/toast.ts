// Notifications in the top right corner for what the site's own buttons (facade) did: "♥ Liked", "⏱ Queued",
// "★ Now following" with the work's thumbnail or the artist's avatar and name. Own shadow root, like quick buttons.
// Newest at the bottom, at most MAX_TOASTS: a new one pushes the oldest (top) out at once. A toast with the same key
// (the same work or artist) replaces the earlier one, so liking and unliking a post leaves one toast, the last.
// "undone": the site's action was taken back (an unlike); the library keeps what it had, and the toast says so.
// The same free-form toast (an icon and a heading) says "⧉ Merged" after Report duplicate.
import type { ArtistStatus, WorkStatus } from '@/utils/types';
import { icon as drawIcon, type IconName } from '@/utils/icons';
import styles from './toast.css?inline';

export type ToastInput = (
    | { kind: 'work'; status: WorkStatus; changed: boolean; title?: string; subtitle?: string; imageUrl?: string }
    | { kind: 'artist'; status: ArtistStatus; changed: boolean; title?: string; subtitle?: string; imageUrl?: string }
    | { kind: 'error'; title: string; subtitle?: string }
    | { kind: 'undone'; icon: IconName; heading: string; avatar?: boolean; title?: string; subtitle?: string; imageUrl?: string }
) & { key?: string };

const SHOW_MS = 3500;
const MAX_TOASTS = 3;
const LEAVE_MS = 200;
const PUSHED_OUT_MS = 100;

const WORK_TEXT: Record<WorkStatus, [IconName, string]> = {
    Liked: ['heart', 'Liked'],
    Queued: ['clock', 'Queued'],
    Disliked: ['cross', 'Disliked'],
};
const ARTIST_TEXT: Record<ArtistStatus, [IconName, string]> = {
    Watching: ['star', 'Now following'],
    Queued: ['clock', 'Artist queued'],
    Seen: ['check', 'Seen'],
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

    let icon: IconName;
    let heading: string;
    if (input.kind === 'error') {
        toast.dataset.status = 'error';
        icon = 'warning';
        heading = input.title;
    } else if (input.kind === 'undone') {
        toast.dataset.status = 'undone';
        ({ icon, heading } = input);
    } else {
        toast.dataset.status = input.status;
        [icon, heading] = input.kind === 'work' ? WORK_TEXT[input.status] : ARTIST_TEXT[input.status];
        // Saved before with this status (a like again after an unlike on X): say so instead of a change.
        if (!input.changed) heading = `${heading} · already in library`;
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
    iconEl.append(drawIcon(icon));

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
    const active = () => [...list.children].filter((t) => !t.classList.contains('leaving')) as HTMLElement[];
    if (input.key) {
        toast.dataset.key = input.key;
        active().filter((t) => t.dataset.key === input.key).forEach((t) => t.remove());
    }
    list.append(toast);
    for (const old of active().slice(0, -MAX_TOASTS)) dismiss(old, PUSHED_OUT_MS);

    let timer = setTimeout(() => dismiss(toast), SHOW_MS);
    toast.addEventListener('mouseenter', () => clearTimeout(timer));
    toast.addEventListener('mouseleave', () => { timer = setTimeout(() => dismiss(toast), SHOW_MS / 2); });
    toast.addEventListener('click', () => dismiss(toast));
}

function dismiss(toast: HTMLElement, ms = LEAVE_MS) {
    if (!toast.isConnected || toast.classList.contains('leaving')) return;
    toast.style.transitionDuration = `${ms}ms`;
    toast.classList.add('leaving');
    setTimeout(() => toast.remove(), ms);
}

import './style.css';
import { storage } from 'wxt/utils/storage';
import { QUEUE_CACHE_KEY } from '@/utils/queue';
import { iconText } from '@/utils/icons';
import { sendMessage } from '@/utils/messaging';
import {
    DEFAULT_SETTINGS, HOTKEY_ACTIONS, UNDO_CHOICES, isAllowedKey, keyLabel, loadSettings, sameKey, saveSettings,
    watchSettings, type HotkeyAction, type KeyCombo, type Settings,
} from '@/utils/settings';
import type { Platform } from '@/utils/types';

// The options page (the popup's ⚙, the browser's extension settings): the panel's hotkeys, where they are off, the
// Later queue's order, the Undo time and the buttons linked with the sites'. Every change is saved at once (utils/settings.ts); open tabs follow it.
// Signed in, they are kept with the account too (utils/settings-sync.ts) and follow it to other browsers.

const PLATFORMS: Platform[] = ['Pixiv', 'X', 'Danbooru', 'ArtStation', 'DeviantArt'];
// Keys the panel already uses for itself.
const FIXED_KEYS = 'Ctrl+Z (undo), Shift+← / → (queue), ← / → (queue, on a queued work)';

const app = document.querySelector<HTMLElement>('#app')!;
let settings: Settings = DEFAULT_SETTINGS;
// The action whose key is being recorded, and the message under the hotkeys.
let recording: HotkeyAction | null = null;
let message: { text: string; error: boolean } | null = null;

const hotkeysSection = section('Hotkeys', 'On a work or an artist page, with the panel. Letters and digits, with or without Shift.');
const offSection = section('Hotkeys off on', 'There the site keeps its own keys (ArtStation\'s L likes, Danbooru\'s Shift+F unfavorites). Ctrl+Z still undoes.');
const queueSection = section('Later queue', 'The order N and Shift+N go through your queued works. From the next page you open.');
const undoSection = section('Undo', 'How long a change in the panel can be undone (the bar above the panel, Ctrl+Z).');
const linkedSection = section('Linked buttons', 'The sites\' own buttons and the extension\'s act together. Turn a link off and a click counts only where you made it.');
// Wide: the hotkeys across the top, then the linked buttons, the other three side by side under them (one column on a narrow window).
const others = document.createElement('div');
others.className = 'columns';
others.append(offSection.box, queueSection.box, undoSection.box);
app.append(hotkeysSection.box, linkedSection.box, others,
    text('p', 'Signed in, these settings are kept with your account and follow it to your other browsers.', 'muted sync-note'));

// The hotkeys in three groups side by side, with short labels (the full ones are in messages).
const GROUPS: { title: string; keys: [HotkeyAction, string][] }[] = [
    { title: 'Work', keys: [['workLiked', '♥ Like'], ['workDisliked', '✕ Dislike'], ['workQueued', '⏱ Later']] },
    { title: 'Artist', keys: [['artistWatching', '★ Follow'], ['artistQueued', '⏱ Later'], ['artistSeen', '✓ Seen']] },
    { title: 'Queue', keys: [['queueNext', 'Next'], ['queuePrevious', 'Previous']] },
];

void loadSettings().then((s) => {
    settings = s;
    render();
});
// The account's settings, if another browser changed them: they arrive through watchSettings below.
void sendMessage('syncSettings').catch(() => {});
// Another tab with this page open.
watchSettings((s) => {
    settings = s;
    render();
});

function render() {
    renderHotkeys();
    renderLinked();
    renderOff();
    renderQueue();
    renderUndo();
}

function renderHotkeys() {
    const keyRow = ([id, label]: [HotkeyAction, string]) => {
        const key = document.createElement('button');
        const changed = !sameKey(settings.keys[id], DEFAULT_SETTINGS.keys[id]);
        key.className = 'key' + (recording === id ? ' recording' : '') + (changed ? ' changed' : '');
        key.textContent = recording === id ? 'Press a key…' : keyLabel(settings.keys[id]);
        key.title = recording === id
            ? 'Escape cancels'
            : `Click, then press the new key${changed ? ` (default ${keyLabel(DEFAULT_SETTINGS.keys[id])})` : ''}`;
        key.addEventListener('click', () => {
            recording = recording === id ? null : id;
            message = null;
            renderHotkeys();
        });
        const row = document.createElement('div');
        row.className = 'row';
        row.append(text('span', label), key);
        return row;
    };
    const groups = document.createElement('div');
    groups.className = 'groups';
    groups.append(...GROUPS.map((g) => {
        const box = document.createElement('div');
        box.className = 'group';
        box.append(text('h3', g.title), ...g.keys.map(keyRow));
        return box;
    }));
    const reset = button('Reset hotkeys', () => {
        recording = null;
        message = null;
        void update({ keys: { ...DEFAULT_SETTINGS.keys } });
    });
    reset.disabled = HOTKEY_ACTIONS.every(({ id }) => sameKey(settings.keys[id], DEFAULT_SETTINGS.keys[id]));
    const footer = document.createElement('div');
    footer.className = 'footer';
    footer.append(
        message ? text('p', message.text, message.error ? 'error' : 'muted') : text('p', `Also: ${FIXED_KEYS}.`, 'muted'),
        reset,
    );
    hotkeysSection.body.replaceChildren(groups, footer);
}

// The next key pressed is the recorded action's: Escape cancels; a key another action has is refused.
window.addEventListener('keydown', (e) => {
    if (!recording) return;
    e.preventDefault();
    if (e.code === 'Escape') {
        recording = null;
        message = null;
        renderHotkeys();
        return;
    }
    if (['ShiftLeft', 'ShiftRight'].includes(e.code)) return;
    if (e.ctrlKey || e.altKey || e.metaKey || !isAllowedKey(e.code)) {
        message = { text: 'Only letters and digits, with or without Shift.', error: true };
        renderHotkeys();
        return;
    }
    const combo: KeyCombo = { code: e.code, shift: e.shiftKey };
    const taken = HOTKEY_ACTIONS.find(({ id }) => id !== recording && sameKey(settings.keys[id], combo));
    if (taken) {
        message = { text: `${keyLabel(combo)} is already "${taken.label}".`, error: true };
        renderHotkeys();
        return;
    }
    const id = recording;
    recording = null;
    message = { text: `"${HOTKEY_ACTIONS.find((a) => a.id === id)!.label}": ${keyLabel(combo)}.`, error: false };
    void update({ keys: { ...settings.keys, [id]: combo } });
});

function renderLinked() {
    linkedSection.body.replaceChildren(
        checkbox('Like, bookmark or favorite on a site → the work is saved to my library', settings.siteLikes, (siteLikes) => void update({ siteLikes })),
        checkbox('Follow or watch on a site → the artist is saved to my library', settings.siteFollows, (siteFollows) => void update({ siteFollows })),
        checkbox('♥ Like in the extension → the work is bookmarked on Pixiv', settings.pixivBookmark, (pixivBookmark) => void update({ pixivBookmark })),
    );
}

function renderOff() {
    offSection.body.replaceChildren(...PLATFORMS.map((platform) => checkbox(platform, settings.hotkeysOff.includes(platform), (on) => {
        const off = new Set(settings.hotkeysOff);
        if (on) off.add(platform);
        else off.delete(platform);
        void update({ hotkeysOff: PLATFORMS.filter((p) => off.has(p)) });
    })));
}

function renderQueue() {
    queueSection.body.replaceChildren(
        radio('queue', 'Oldest first (the order you queued them)', settings.queueOrder === 'Oldest', () => void setQueueOrder('Oldest')),
        radio('queue', 'Newest first', settings.queueOrder === 'Newest', () => void setQueueOrder('Newest')),
    );
}

// The cached queue is in the old order: it goes, and the next page loads the queue anew.
async function setQueueOrder(queueOrder: Settings['queueOrder']) {
    await storage.removeItem(QUEUE_CACHE_KEY as `local:${string}`);
    await update({ queueOrder });
}

function renderUndo() {
    undoSection.body.replaceChildren(...UNDO_CHOICES.map((seconds) =>
        radio('undo', `${seconds} s${seconds === DEFAULT_SETTINGS.undoSeconds ? ' (default)' : ''}`,
            settings.undoSeconds === seconds, () => void update({ undoSeconds: seconds }))));
}

async function update(change: Partial<Settings>) {
    settings = { ...settings, ...change };
    render();
    await saveSettings(settings);
}

function section(title: string, hint: string) {
    const box = document.createElement('section');
    const body = document.createElement('div');
    body.className = 'body';
    box.append(text('h2', title), text('p', hint, 'muted'), body);
    return { box, body };
}

function checkbox(label: string, checked: boolean, onChange: (on: boolean) => void): HTMLElement {
    const box = document.createElement('label');
    box.className = 'choice';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.addEventListener('change', () => onChange(input.checked));
    box.append(input, text('span', label));
    return box;
}

function radio(name: string, label: string, checked: boolean, onPick: () => void): HTMLElement {
    const box = document.createElement('label');
    box.className = 'choice';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.checked = checked;
    input.addEventListener('change', () => { if (input.checked) onPick(); });
    box.append(input, text('span', label));
    return box;
}

function button(label: string, onClick: () => void): HTMLButtonElement {
    const b = document.createElement('button');
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
}

function text(tag: string, value: string, className?: string): HTMLElement {
    const el = document.createElement(tag);
    el.append(...iconText(value));
    if (className) el.className = className;
    return el;
}

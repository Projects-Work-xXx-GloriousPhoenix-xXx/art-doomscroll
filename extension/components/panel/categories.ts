import { changeCategory } from '@/utils/categories';
import { icon } from '@/utils/icons';
import { sendMessage, type Category, type CategoryCounts } from '@/utils/messaging';
import { queuePosition, setQueueFilter } from '@/utils/queue';
import { getState, type PageState, type QueueFilter } from '@/utils/state';
import type { Platform } from '@/utils/types';

// The panel's categories (docs/categories.md): the open work's, under its buttons, and the queue bar's menu that
// chooses which part of the queue to go through. Their markup is in panel.ts. Text from the server goes in as text nodes only.

// More than this many (a group picture) wait behind "+N".
const SHOWN = 6;
// The menu gets a search field from this many categories on.
const SEARCH_FROM = 10;
const SUGGEST_DELAY_MS = 200;
const GROUPS: [Category['kind'], string][] = [['Own', 'Mine'], ['Character', 'Characters'], ['Series', 'Series']];

export function createCategoryUi(platform: Platform) {
    let root: HTMLElement | null = null;
    const $ = <T extends HTMLElement>(selector: string) => root!.querySelector<T>(selector)!;

    // The open work's row.
    let forWork: string | null = null;
    let shown: Category[] | null = null;
    let expanded = false;
    let busy = false;
    let suggestSeq = 0;
    let suggestTimer: ReturnType<typeof setTimeout> | undefined;

    // The queue menu.
    let menuSeq = 0;
    let counts: CategoryCounts | null = null;

    function mount(container: HTMLElement) {
        root = container;
        forWork = null;
        shown = null;
        for (const input of root.querySelectorAll<HTMLInputElement>('.queue-menu-search, .cats-input')) {
            // As in Report duplicate: keys typed here are not the page's shortcuts.
            for (const type of ['keydown', 'keyup', 'keypress'] as const) {
                input.addEventListener(type, (e) => e.stopPropagation());
            }
        }

        $('.queue-label').addEventListener('click', () => toggleMenu());
        $('.queue-menu-search').addEventListener('input', showMenu);
        $('.queue-menu').addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                toggleMenu(false);
                $('.queue-label').focus();
            } else moveFocus(e, '.queue-menu');
        });
        // A click elsewhere in the panel closes what is open; one on the page: closeAll, from panel.ts.
        root.addEventListener('pointerdown', (e) => {
            const target = e.target as HTMLElement;
            if (!target.closest('.queue-menu, .queue-label')) toggleMenu(false);
            if (!target.closest('.cats')) toggleAdd(false);
        });

        const input = $<HTMLInputElement>('.cats-input');
        input.addEventListener('input', () => {
            clearTimeout(suggestTimer);
            suggestTimer = setTimeout(() => void suggest(), SUGGEST_DELAY_MS);
        });
        $('.cats-add').addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                e.stopPropagation();
                toggleAdd(false);
            } else if (e.key === 'Enter' && e.target === input) {
                e.preventDefault();
                if (input.value.trim()) void change({ name: input.value });
            } else moveFocus(e, '.cats-add');
        });
    }

    // ↑ / ↓ through a list's buttons and its field.
    function moveFocus(e: KeyboardEvent, list: string) {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
        e.preventDefault();
        e.stopPropagation();
        const stops = [...root!.querySelectorAll<HTMLElement>(`${list} input, ${list} button`)].filter((el) => !el.hidden);
        const at = stops.indexOf(e.target as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1);
        stops[Math.max(0, Math.min(at, stops.length - 1))]?.focus();
    }

    function closeAll() {
        if (!root) return;
        toggleMenu(false);
        toggleAdd(false);
    }

    function render(s: PageState) {
        if (!root) return;
        // Also while its status is being changed: the row stays.
        const inLibrary = s.categories !== null && !s.signedOut && (s.save.kind === 'saved' || s.save.kind === 'saving');
        const work = inLibrary ? s.work?.externalId ?? null : null;
        if (work !== forWork) {
            forWork = work;
            expanded = false;
            toggleAdd(false);
            showError(null);
        }
        $('.cats').hidden = work === null;
        if (s.categories !== shown) {
            shown = s.categories;
            showChips();
        }
    }

    function showChips() {
        const all = shown ?? [];
        const some = expanded ? all : all.slice(0, SHOWN);
        const chips = some.map((c) => {
            const chip = element('span', `cat ${c.kind.toLowerCase()}`);
            const name = element('span', 'cat-name', c.name);
            name.title = `${c.name} (${c.kind === 'Own' ? 'my category' : c.kind.toLowerCase()})`;
            const remove = element('button', 'cat-remove');
            remove.append(icon('cross', 11));
            remove.title = 'Take this category off';
            remove.setAttribute('aria-label', `Take ${c.name} off`);
            remove.addEventListener('click', () => void change({ categoryId: c.id, remove: true }));
            chip.append(name, remove);
            return chip;
        });
        const buttons: HTMLElement[] = [];
        if (all.length > some.length) {
            const more = element('button', 'cat-more', `+${all.length - some.length}`);
            more.title = all.slice(SHOWN).map((c) => c.name).join(', ');
            more.addEventListener('click', () => { expanded = true; showChips(); });
            buttons.push(more);
        }
        const add = element('button', 'cat-add');
        add.append(icon('plus', 11), all.length ? 'Add' : 'Category');
        add.title = 'Add a character, a series or a category of your own';
        add.addEventListener('click', () => toggleAdd());
        buttons.push(add);
        $('.cats-list').replaceChildren(...chips, ...buttons);
    }

    function toggleAdd(open = $('.cats-add').hidden) {
        const box = $('.cats-add');
        if (box.hidden === !open) return;
        box.hidden = !open;
        const input = $<HTMLInputElement>('.cats-input');
        input.value = '';
        suggestSeq++;
        $('.cats-suggest').replaceChildren();
        if (!open) return;
        showError(null);
        input.focus();
        void suggest();
    }

    // What is typed: matching categories, and a new one of that name. Nothing typed: my own ones.
    async function suggest() {
        const seq = ++suggestSeq;
        const search = $<HTMLInputElement>('.cats-input').value.trim();
        let items: Category[];
        try {
            items = search
                ? await sendMessage('suggestCategories', { search })
                : (await sendMessage('listCategories', { platform, status: 'Queued' })).categories.filter((c) => c.kind === 'Own').slice(0, 8);
        } catch {
            items = [];
        }
        if (seq !== suggestSeq) return;
        const has = new Set((shown ?? []).map((c) => c.id));
        const rows = items.filter((c) => !has.has(c.id)).map((c) => {
            const row = element('button', 'menu-row');
            row.append(element('span', 'menu-name', c.name), element('span', 'menu-count', c.kind === 'Own' ? 'mine' : c.kind.toLowerCase()));
            row.addEventListener('click', () => void change({ categoryId: c.id }));
            return row;
        });
        if (search && !items.some((c) => c.name.toLowerCase() === search.toLowerCase())) {
            const row = element('button', 'menu-row');
            row.append(element('span', 'menu-name', `Create “${search}”`), element('span', 'menu-count', 'mine'));
            row.addEventListener('click', () => void change({ name: search }));
            rows.push(row);
        }
        $('.cats-suggest').replaceChildren(...rows);
    }

    async function change(what: { categoryId?: string; name?: string; remove?: boolean }) {
        if (busy) return;
        busy = true;
        $('.cats').classList.add('busy');
        const error = await changeCategory(what);
        busy = false;
        $('.cats').classList.remove('busy');
        if (!error) toggleAdd(false);
        showError(error);
    }

    function showError(message: string | null) {
        $('.cats-error').textContent = message ?? '';
        $('.cats-error').hidden = !message;
    }

    // "3 of 12 ▾", with the chosen category before it.
    function renderLabel(s: PageState) {
        const label = $<HTMLButtonElement>('.queue-label');
        if (s.queue.kind !== 'ready') return;
        const { total } = s.queue;
        const position = queuePosition(s);
        const filter = s.queueFilter;
        const name = filter.kind === 'category' ? filter.name : filter.kind === 'none' ? 'No category' : null;
        const text = element('span', 'queue-count');
        if (total === 0) text.textContent = name ? 'nothing left' : 'Queue is empty';
        else if (position !== null) text.append(element('b', '', String(position)), ` of ${total}`);
        else text.append(element('b', '', String(total)), name ? ' left' : ' left in queue');
        label.disabled = total === 0 && !name;
        label.title = label.disabled ? '' : `${name ? `Going through: ${name}. ` : ''}Choose a category`;
        label.replaceChildren(
            ...(name ? [element('span', 'queue-filter', name)] : []),
            text,
            ...(label.disabled ? [] : [element('span', 'caret', '▾')]),
        );
    }

    function toggleMenu(open = $('.queue-menu').hidden) {
        const menu = $('.queue-menu');
        if (menu.hidden === !open) return;
        menu.hidden = !open;
        $('.queue-label').setAttribute('aria-expanded', String(open));
        menuSeq++;
        if (!open) return;
        $<HTMLInputElement>('.queue-menu-search').value = '';
        showMenu();
        void loadMenu(menuSeq);
    }

    async function loadMenu(seq: number) {
        try {
            const loaded = await sendMessage('listCategories', { platform, status: 'Queued' });
            if (seq !== menuSeq) return;
            counts = loaded;
            showMenu();
            const search = $('.queue-menu-search');
            if (!search.hidden) search.focus();
        } catch {
            if (seq === menuSeq && !counts) $('.queue-menu-list').replaceChildren(element('div', 'menu-note', 'Categories didn’t load. Try again.'));
        }
    }

    function showMenu() {
        const list = $('.queue-menu-list');
        if (!counts) {
            list.replaceChildren(element('div', 'menu-note', 'Loading…'));
            return;
        }
        const filter = getState().queueFilter;
        const categories = counts.categories.filter((c) => c.works > 0);
        const field = $<HTMLInputElement>('.queue-menu-search');
        field.hidden = categories.length < SEARCH_FROM;
        const search = field.value.trim().toLowerCase();

        const row = (name: string, works: number, to: QueueFilter) => {
            const on = filter.kind === to.kind && (filter.kind !== 'category' || (to.kind === 'category' && to.id === filter.id));
            const button = element('button', `menu-row${on ? ' on' : ''}`);
            button.setAttribute('aria-pressed', String(on));
            button.append(element('span', 'menu-name', name), element('span', 'menu-count', String(works)));
            button.addEventListener('click', () => {
                toggleMenu(false);
                if (!on) void setQueueFilter(platform, to);
            });
            return button;
        };
        const rows: HTMLElement[] = search ? [] : [row('Everything', counts.total, { kind: 'all' })];
        for (const [kind, title] of GROUPS) {
            const group = categories.filter((c) => c.kind === kind && c.name.toLowerCase().includes(search));
            if (!group.length) continue;
            rows.push(element('div', 'menu-group', title), ...group.map((c) => row(c.name, c.works, { kind: 'category', id: c.id, name: c.name })));
        }
        if (!search && counts.uncategorized > 0 && categories.length > 0) {
            rows.push(element('div', 'menu-group', 'Other'), row('No category', counts.uncategorized, { kind: 'none' }));
        }
        if (!rows.length) rows.push(element('div', 'menu-note', 'Nothing found'));
        list.replaceChildren(...rows);
    }

    return { mount, render, renderLabel, closeAll };
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ''): HTMLElementTagNameMap[K] {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    return el;
}

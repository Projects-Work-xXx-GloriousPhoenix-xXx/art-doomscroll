import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { Category, Work } from '../../core/api.models';
import { LibraryApi } from '../../core/library-api';

const SUGGEST_DELAY_MS = 200;

// A category was given to these works, or taken off them.
export interface CategoryChange {
    category: Category;
    workIds: string[];
    removed: boolean;
}

// The categories of one work or of the selected ones: what they have (× takes it off all of them) and a field to add one.
// Every change is saved at once; the page updates the tiles and the `works` given here.
@Component({
    selector: 'app-category-dialog',
    host: { '(keydown)': 'onKeydown($event)' },
    template: `
        <div class="backdrop" (click)="closed.emit()"></div>
        <div class="dialog" role="dialog" aria-modal="true" aria-label="Categories">
            <h2>Categories</h2>
            <p class="hint">{{ works().length === 1 ? (works()[0].title ?? 'Untitled') : works().length + ' works' }}</p>
            @if (present().length > 0) {
                <ul class="chips">
                    @for (c of present(); track c.category.id) {
                        <li [class.own]="c.category.kind === 'Own'">
                            <span class="name" [title]="c.category.name">{{ c.category.name }}</span>
                            @if (c.count < works().length) {
                                <span class="n">{{ c.count }} of {{ works().length }}</span>
                            }
                            <button type="button" [disabled]="busy()" title="Take it off" [attr.aria-label]="'Take ' + c.category.name + ' off'" (click)="change({ categoryId: c.category.id }, true)"><svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" /></svg></button>
                        </li>
                    }
                </ul>
            }
            <form (submit)="$event.preventDefault(); add()">
                <input #field type="text" maxlength="60" autocomplete="off" placeholder="Add a character, a series or your own" aria-label="Add a category" [value]="search()" (input)="onSearch($any($event.target).value)" />
            </form>
            <div class="suggest">
                @for (c of suggestions(); track c.id) {
                    <button type="button" class="row" [disabled]="busy()" (click)="change({ categoryId: c.id })">
                        <span class="name">{{ c.name }}</span><span class="n">{{ c.kind === 'Own' ? 'mine' : c.kind.toLowerCase() }}</span>
                    </button>
                }
                @if (canCreate()) {
                    <button type="button" class="row" [disabled]="busy()" (click)="add()">
                        <span class="name">Create “{{ search().trim() }}”</span><span class="n">mine</span>
                    </button>
                }
            </div>
            @if (error(); as e) { <p class="error" role="alert">{{ e }}</p> }
            <div class="buttons">
                @if (last(); as l) {
                    <span class="done" role="status">
                        {{ l.removed ? 'Taken off' : 'Added to' }} {{ l.workIds.length === 1 ? '1 work' : l.workIds.length + ' works' }}: {{ l.category.name }}
                    </span>
                    <button type="button" [disabled]="busy()" (click)="undo()">Undo</button>
                }
                <button type="button" class="primary" (click)="closed.emit()">Done</button>
            </div>
        </div>
    `,
    styleUrl: './category-dialog.component.scss',
})
export class CategoryDialogComponent {
    private readonly api = inject(LibraryApi);
    readonly works = input.required<Work[]>();
    readonly changed = output<CategoryChange>();
    readonly closed = output<void>();

    protected readonly search = signal('');
    private readonly found = signal<Category[]>([]);
    // What was searched for when `found` came.
    private readonly foundFor = signal<string | null>(null);
    protected readonly busy = signal(false);
    protected readonly error = signal<string | null>(null);
    protected readonly last = signal<CategoryChange | null>(null);
    private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
    private timer: ReturnType<typeof setTimeout> | undefined;
    private seq = 0;

    // In the order of a work's categories; the ones most works have first within a kind.
    protected readonly present = computed(() => {
        const counts = new Map<string, { category: Category; count: number }>();
        for (const category of this.works().flatMap((w) => w.categories)) {
            const c = counts.get(category.id);
            if (c) c.count++;
            else counts.set(category.id, { category, count: 1 });
        }
        return [...counts.values()].sort((a, b) =>
            KIND_ORDER[a.category.kind] - KIND_ORDER[b.category.kind] || b.count - a.count || byName(a.category, b.category));
    });
    // Without what all of them have already.
    protected readonly suggestions = computed(() => {
        const all = new Set(this.present().filter((c) => c.count === this.works().length).map((c) => c.category.id));
        return this.found().filter((c) => !all.has(c.id));
    });
    protected readonly canCreate = computed(() => {
        const name = this.search().trim().toLowerCase();
        return !!name && this.foundFor() === this.search().trim() && !this.found().some((c) => c.name.toLowerCase() === name);
    });

    constructor() {
        afterNextRender(() => this.field().nativeElement.focus());
        inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
        void this.suggest();
    }

    // The page's hotkeys (tabs, arrows, R) wait; Escape goes on to the page, which closes the dialog.
    protected onKeydown(event: KeyboardEvent): void {
        if (event.key !== 'Escape') event.stopPropagation();
    }

    protected onSearch(value: string): void {
        this.search.set(value);
        clearTimeout(this.timer);
        this.timer = setTimeout(() => void this.suggest(), SUGGEST_DELAY_MS);
    }

    // Nothing typed: my own ones.
    private async suggest(): Promise<void> {
        const seq = ++this.seq;
        const search = this.search().trim();
        let found: Category[] = [];
        try {
            found = search ? await this.api.suggestCategories(search)
                : (await this.api.categories()).categories.filter((c) => c.kind === 'Own');
        } catch {
            // Typing a name and Enter still work.
        }
        if (seq !== this.seq) return;
        this.found.set(found);
        this.foundFor.set(search);
    }

    // Enter: the category of that name, or a new one of my own.
    protected add(): void {
        const name = this.search().trim();
        if (name) void this.change({ name });
    }

    protected async change(what: { categoryId: string } | { name: string }, remove = false): Promise<void> {
        const works = this.works();
        const category = await this.send(works.map((w) => w.id), what, remove);
        if (!category) return;
        const workIds = works.filter((w) => w.categories.some((c) => c.id === category.id) === remove).map((w) => w.id);
        this.last.set(workIds.length > 0 ? { category, workIds, removed: remove } : null);
        if (remove) return;
        this.search.set('');
        clearTimeout(this.timer);
        void this.suggest();
        this.field().nativeElement.focus();
    }

    // Only the works the last change changed.
    protected async undo(): Promise<void> {
        const last = this.last();
        if (last && await this.send(last.workIds, { categoryId: last.category.id }, !last.removed)) this.last.set(null);
    }

    private async send(workIds: string[], what: { categoryId: string } | { name: string }, remove: boolean): Promise<Category | null> {
        if (this.busy()) return null;
        this.busy.set(true);
        this.error.set(null);
        try {
            const category = await this.api.changeCategory(workIds, what, remove);
            this.changed.emit({ category, workIds, removed: remove });
            return category;
        } catch {
            this.error.set('Couldn’t save. Try again.');
            return null;
        } finally {
            this.busy.set(false);
        }
    }
}

const KIND_ORDER: Record<Category['kind'], number> = { Own: 0, Character: 1, Series: 2 };
const byName = (a: Category, b: Category) => a.name.toLowerCase().localeCompare(b.name.toLowerCase());

// The work's categories after the change, in the API's order (the first one is the work's group).
export function withChange(categories: Category[], { category, removed }: CategoryChange): Category[] {
    const others = categories.filter((c) => c.id !== category.id);
    return removed ? others : [...others, category].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || byName(a, b));
}

import { Component, computed, input, output, signal } from '@angular/core';
import { Category, CategoryCounts } from '../../core/api.models';

const KINDS: { kind: Category['kind']; title: string }[] = [
    { kind: 'Own', title: 'Mine' },
    { kind: 'Character', title: 'Characters' },
    { kind: 'Series', title: 'Series' },
];
// The search field shows from this many categories on.
const SEARCH_FROM = 10;

// The Category pill's panel on the Library page: which category to show, with how many works each has.
@Component({
    selector: 'app-category-menu',
    template: `
        @if (counts(); as c) {
            @if (c.categories.length >= searchFrom) {
                <input type="text" placeholder="Find a category" aria-label="Find a category" [value]="search()" (input)="search.set($any($event.target).value)" />
            }
            <div class="list" role="radiogroup" aria-label="Category">
                @if (!search().trim()) {
                    <button type="button" role="radio" [attr.aria-checked]="!current()" [class.active]="!current()" (click)="choose.emit(null)">
                        <span class="name">Any</span><span class="n">{{ c.total.toLocaleString() }}</span>
                    </button>
                    <button type="button" role="radio" [attr.aria-checked]="current() === 'none'" [class.active]="current() === 'none'" (click)="choose.emit('none')">
                        <span class="name">No category</span><span class="n">{{ c.uncategorized.toLocaleString() }}</span>
                    </button>
                }
                @for (g of groups(); track g.kind) {
                    <h3>{{ g.title }}</h3>
                    @for (cat of g.items; track cat.id) {
                        <button type="button" role="radio" [attr.aria-checked]="current() === cat.id" [class.active]="current() === cat.id" [title]="cat.name" (click)="choose.emit(cat.id)">
                            <span class="name">{{ cat.name }}</span><span class="n">{{ cat.works.toLocaleString() }}</span>
                        </button>
                    }
                } @empty {
                    <p>{{ search().trim() ? 'Nothing found' : 'No categories yet' }}</p>
                }
            </div>
        } @else {
            <p>{{ failed() ? 'Couldn’t load the categories. Try the refresh button.' : 'Loading…' }}</p>
        }
    `,
    styles: `
        :host { display: flex; flex-direction: column; gap: 6px; }
        .list { display: flex; flex-direction: column; max-height: min(400px, 55vh); overflow-y: auto; scrollbar-width: thin; scrollbar-color: #555 transparent; }
        input {
            box-sizing: border-box; width: 100%; padding: 7px 10px;
            border: 1px solid #333; border-radius: 8px; background: #111; color: #eee; font: inherit;
        }
        input:focus { outline: none; border-color: #3b82f6; }
        h3 { margin: 8px 8px 2px; color: #888; font-size: 12px; font-weight: 400; }
        p { margin: 4px 8px; color: #888; }
        button {
            display: flex; flex: none; align-items: baseline; gap: 12px; padding: 5px 8px;
            border: 0; border-radius: 6px; background: none; color: #ccc; font: inherit; text-align: left; cursor: pointer;
        }
        button:hover { background: #2a2a2a; color: #fff; }
        button.active { background: #1e3a5f; color: #fff; }
        .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .n { color: #888; font-size: 12px; }
    `,
})
export class CategoryMenuComponent {
    readonly counts = input.required<CategoryCounts | undefined>();
    readonly failed = input(false);
    // A category's id, 'none' (works without any), or null: any.
    readonly current = input.required<string | null>();
    readonly choose = output<string | null>();
    protected readonly searchFrom = SEARCH_FROM;
    protected readonly search = signal('');
    protected readonly groups = computed(() => {
        const search = this.search().trim().toLowerCase();
        const found = (this.counts()?.categories ?? []).filter((c) => c.name.toLowerCase().includes(search));
        return KINDS.map((k) => ({ ...k, items: found.filter((c) => c.kind === k.kind) })).filter((g) => g.items.length > 0);
    });
}

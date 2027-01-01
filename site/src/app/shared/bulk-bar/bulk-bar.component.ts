import { Component, input, output } from '@angular/core';
import { IconComponent, IconName } from '../icon/icon.component';

export interface BulkAction {
    status: string;
    icon: IconName;
    label: string;
}

// The bar of bulk actions at the bottom of the Library and Artists pages while Select is on: how many are picked,
// the page's statuses, Remove, Select page and Done. The page does the work.
@Component({
    selector: 'app-bulk-bar',
    imports: [IconComponent],
    template: `
        <div class="bar" role="toolbar" aria-label="Bulk actions">
            <span class="count">{{ count() === 0 ? hint() : count() + ' selected' }}</span>
            <button type="button" class="plain" (click)="selectPage.emit()">{{ allOnPage() ? 'Unselect page' : 'Select page' }}</button>
            @if (count() > 0) {
                <button type="button" class="plain" (click)="clear.emit()">Clear</button>
            }
            <span class="spacer"></span>
            @for (action of actions(); track action.status) {
                <button type="button" [attr.data-status]="action.status" [disabled]="count() === 0" [title]="action.label + ' the selected'" (click)="setStatus.emit(action.status)">
                    <app-icon class="icon" [name]="action.icon" />{{ action.label }}
                </button>
            }
            @if (withCategory()) {
                <button type="button" [disabled]="count() === 0" title="Give the selected a category, or take one off" (click)="category.emit()">Category…</button>
            }
            <button type="button" class="danger" [disabled]="count() === 0" [title]="removeTitle()" (click)="remove.emit()">Remove</button>
            <button type="button" class="done" title="Leave selection (Esc)" (click)="done.emit()">Done</button>
        </div>
    `,
    styles: `
        :host { position: sticky; bottom: 12px; z-index: 6; display: block; margin-top: 16px; }
        .bar {
            display: flex; flex-wrap: wrap; align-items: center; gap: 8px;
            padding: 8px 10px 8px 16px;
            border: 1px solid #3a3a3a; border-radius: 12px;
            background: #1b1b1b; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
            animation: rise 0.18s ease;
        }
        .count { color: #ddd; font-weight: 500; margin-right: 4px; }
        .spacer { flex: 1; }
        button {
            display: inline-flex; align-items: center; gap: 6px;
            padding: 6px 12px; border: 1px solid #333; border-radius: 8px;
            background: #222; color: #ddd; font: inherit; cursor: pointer;
        }
        button:hover:not(:disabled) { background: #2a2a2a; color: #fff; }
        button:disabled { opacity: 0.4; cursor: default; }
        button.plain { border-color: transparent; background: none; color: #9ab; padding: 6px 8px; }
        button.plain:hover { background: #222; }
        button[data-status='Liked'] .icon { color: #ff4d6d; }
        button[data-status='Queued'] .icon { color: #3b82f6; }
        button[data-status='Watching'] .icon { color: #f5b301; }
        button.danger:hover:not(:disabled) { background: #4a1f1f; border-color: #6b2b2b; color: #fca5a5; }
        button.done { border-color: #3b82f6; background: #1e3a5f; color: #fff; }
        button.done:hover { background: #24497a; }
        @keyframes rise { from { transform: translateY(8px); opacity: 0; } }
        @media (max-width: 600px) { .spacer { display: none; } }
    `,
})
export class BulkBarComponent {
    readonly count = input.required<number>();
    readonly actions = input.required<BulkAction[]>();
    readonly allOnPage = input(false);
    readonly hint = input('Click to select');
    readonly removeTitle = input('Remove the selected');
    // Library only: the Category… button.
    readonly withCategory = input(false);
    readonly category = output<void>();
    readonly setStatus = output<string>();
    readonly remove = output<void>();
    readonly selectPage = output<void>();
    readonly clear = output<void>();
    readonly done = output<void>();
}

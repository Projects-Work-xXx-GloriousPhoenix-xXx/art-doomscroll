import { Component, input, output } from '@angular/core';
import { hasModifier, isTyping } from '../keyboard';

// Round-arrow button that reloads a page's data (filters and page stay), also on R (one per page). Spins and is
// disabled while `loading`, so a second click or R cannot send a second request. The page decides what to reload.
// F5 is left alone: it stays the browser's full reload (new app version, a way out of a broken page).
@Component({
    selector: 'app-refresh-button',
    host: { '(document:keydown)': 'onKeydown($event)' },
    template: `
        <button
            type="button"
            [disabled]="loading()"
            [class.spinning]="loading()"
            [attr.aria-label]="label()"
            [title]="label() + ' (R)'"
            (click)="refresh.emit()"
        >
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
                <path
                    d="M13.5 8a5.5 5.5 0 1 1-1.61-3.89M13.5 2.5v3h-3"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.6"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                />
            </svg>
        </button>
    `,
    styles: `
        button {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 34px;
            height: 34px;
            padding: 0;
            border: 1px solid #333;
            border-radius: 8px;
            background: #1a1a1a;
            color: #aaa;
            cursor: pointer;
            transition: background 0.15s, color 0.15s;
        }
        button:hover:not(:disabled) { background: #222; color: #fff; }
        button:disabled { cursor: default; }
        .spinning svg { animation: spin 0.8s linear infinite; }
        @keyframes spin { to { transform: rotate(360deg); } }
    `,
})
export class RefreshButtonComponent {
    readonly loading = input(false);
    readonly label = input('Refresh');
    readonly refresh = output<void>();

    // R by its physical key (event.code), so it works in any keyboard layout; not while typing (r is text there),
    // not with Ctrl (Ctrl+R is the browser's reload), not on key repeat.
    protected onKeydown(event: KeyboardEvent): void {
        if (event.code !== 'KeyR' || event.repeat || hasModifier(event) || isTyping(event.target)) return;
        if (this.loading()) return;
        event.preventDefault();
        this.refresh.emit();
    }
}

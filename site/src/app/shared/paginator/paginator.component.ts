import { Component, computed, input, output } from '@angular/core';
import { hasModifier, isTyping } from '../keyboard';
import { pageItems } from './page-items';

// Page navigation: ‹ 1 … 4 [5] 6 … 10 ›, plus ← / → on the keyboard (one paginator per page).
// Hidden when there is a single page. Emits the page to go to; the page owner navigates.
@Component({
    selector: 'app-paginator',
    templateUrl: './paginator.component.html',
    styleUrl: './paginator.component.scss',
    host: { '(document:keydown)': 'onKeydown($event)' },
})
export class PaginatorComponent {
    readonly page = input.required<number>();
    readonly totalPages = input.required<number>();
    readonly pageChange = output<number>();

    protected readonly items = computed(() => pageItems(this.page(), this.totalPages()));
    protected readonly hasPrevious = computed(() => this.page() > 1);
    protected readonly hasNext = computed(() => this.page() < this.totalPages());

    protected go(page: number): void {
        if (page >= 1 && page <= this.totalPages() && page !== this.page()) this.pageChange.emit(page);
    }

    // Plain arrows only: Alt+← is the browser's Back, Shift/Ctrl+arrows select or jump in text.
    protected onKeydown(event: KeyboardEvent): void {
        if (hasModifier(event) || isTyping(event.target)) return;

        const step = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
        if (step === 0) return;
        const target = this.page() + step;
        if (target < 1 || target > this.totalPages()) return;

        event.preventDefault();
        this.go(target);
    }
}

import { Component, DestroyRef, ElementRef, afterRenderEffect, inject, input, output } from '@angular/core';

// The end of an infinite list: asks for more when it comes near the screen.
@Component({
    selector: 'app-load-more',
    template: `
        @if (failed()) {
            <span>Couldn't load more.</span>
            <button type="button" (click)="more.emit()">Try again</button>
        } @else {
            <span>Loading more…</span>
        }
    `,
    styles: `
        :host { display: flex; justify-content: center; align-items: center; gap: 10px; min-height: 34px; margin-top: 24px; color: #888; }
        button { padding: 6px 14px; border: 1px solid #444; border-radius: 6px; background: #2a2a2a; color: #ddd; font: inherit; }
    `,
    host: { role: 'status' },
})
export class LoadMoreComponent {
    // How many items the list shows: when it grows and the end is still near the screen, more is asked for again.
    readonly count = input.required<number>();
    readonly failed = input(false);
    readonly more = output<void>();

    constructor() {
        const host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting && !this.failed()) this.more.emit();
        }, { rootMargin: '0px 0px 800px 0px' });
        // Observing anew reports the current state at once.
        afterRenderEffect(() => {
            this.count();
            observer.unobserve(host);
            observer.observe(host);
        });
        inject(DestroyRef).onDestroy(() => observer.disconnect());
    }
}

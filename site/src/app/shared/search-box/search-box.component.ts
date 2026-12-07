import { Component, ElementRef, input, linkedSignal, output, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, filter } from 'rxjs';

const SEARCH_DELAY = 300;

// Search field with a clear button and Esc. The page owns the search (usually ?q= in the URL): it passes it in as
// `value` and gets `queryChange` back, debounced, as typed (not trimmed: trimming the value the field gets back would
// eat a space the user has just typed).
@Component({
    selector: 'app-search-box',
    templateUrl: './search-box.component.html',
    styleUrl: './search-box.component.scss',
})
export class SearchBoxComponent {
    readonly value = input('');
    readonly placeholder = input('Search');
    // Not named "search": <input type="search"> fires a native DOM "search" event that bubbles to the host, and a
    // (search) listener would get that Event too.
    readonly queryChange = output<string>();

    // What the field shows: follows `value`, and the user's typing before the debounce sends it.
    protected readonly text = linkedSignal(() => this.value());

    private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');
    private readonly typed = new Subject<string>();

    constructor() {
        // Compared with the current value, not with the previous emission: clearing emits directly, bypassing this
        // stream, and distinctUntilChanged would then block typing the same text again.
        this.typed
            .pipe(
                debounceTime(SEARCH_DELAY),
                filter((text) => text !== this.value()),
                takeUntilDestroyed(),
            )
            .subscribe((text) => this.queryChange.emit(text));
    }

    protected onInput(text: string): void {
        this.text.set(text);
        this.typed.next(text);
    }

    // At once, without the debounce; the focus stays in the field.
    protected clear(): void {
        this.text.set('');
        this.typed.next(''); // replaces a value still waiting in the debounce, so it cannot come back
        this.box().nativeElement.focus();
        if (this.value()) this.queryChange.emit('');
    }
}

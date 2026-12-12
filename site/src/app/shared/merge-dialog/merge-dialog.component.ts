import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, afterNextRender, inject, input, output, signal, viewChild } from '@angular/core';
import { MergeResult, Work } from '../../core/api.models';
import { LibraryApi } from '../../core/library-api';
import { ProxiedImagePipe } from '../proxied-image.pipe';

// Report duplicate (docs/duplicates.md, step 1): paste the link of the same work on another platform (or another
// post of it); found in my library, the two become one work there. Only my library changes.
@Component({
    selector: 'app-merge-dialog',
    imports: [ProxiedImagePipe],
    host: { '(document:keydown.escape)': 'closed.emit()' },
    template: `
        <div class="backdrop" (click)="closed.emit()"></div>
        <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="merge-title">
            <h2 id="merge-title">Report duplicate</h2>
            <p class="hint">The same work saved twice? Merge them into one work in your library: paste the link of
                the other copy (a Pixiv artwork or an X post) or
                <button type="button" class="link" (click)="pick.emit()">pick it in the library</button>.</p>
            <div class="pair">
                <figure>
                    @if (work().thumbnailUrl | proxiedImage; as src) { <img [src]="src" alt="" /> }
                    <figcaption>{{ work().title ?? 'Untitled' }}</figcaption>
                </figure>
                <span class="plus">+</span>
                <figure [class.empty]="!found()">
                    @if (found(); as f) {
                        @if (f.thumbnailUrl | proxiedImage; as src) { <img [src]="src" alt="" /> }
                        <figcaption>{{ f.title ?? 'Untitled' }}</figcaption>
                    } @else {
                        <span>?</span>
                        <figcaption>&nbsp;</figcaption>
                    }
                </figure>
            </div>
            <form (submit)="$event.preventDefault(); found() ? merge() : find()">
                <input
                    #link
                    type="url"
                    placeholder="https://www.pixiv.net/artworks/… or https://x.com/…/status/…"
                    aria-label="Link to the other copy"
                    [value]="url()"
                    (input)="url.set($any($event.target).value); found.set(null); error.set(null)"
                />
                @if (error(); as e) { <p class="error">{{ e }}</p> }
                <div class="buttons">
                    <button type="button" (click)="closed.emit()">Cancel</button>
                    @if (found()) {
                        <button #mergeButton type="submit" class="primary" [disabled]="busy()">{{ busy() ? 'Merging…' : 'Merge' }}</button>
                    } @else {
                        <button type="submit" class="primary" [disabled]="busy() || !url().trim()">{{ busy() ? 'Looking…' : 'Find' }}</button>
                    }
                </div>
            </form>
        </div>
    `,
    styleUrl: './merge-dialog.component.scss',
})
export class MergeDialogComponent {
    private readonly api = inject(LibraryApi);
    readonly work = input.required<Work>();
    // The other copy, when it was picked in the library: only Merge is left.
    readonly other = input<Work | null>(null);
    // "Pick it in the library": the page closes the dialog and lets the user click the other tile.
    readonly pick = output<void>();
    readonly merged = output<MergeResult>();
    readonly closed = output<void>();

    protected readonly url = signal('');
    protected readonly found = signal<Work | null>(null);
    protected readonly error = signal<string | null>(null);
    protected readonly busy = signal(false);
    private readonly link = viewChild.required<ElementRef<HTMLInputElement>>('link');
    private readonly mergeButton = viewChild<ElementRef<HTMLButtonElement>>('mergeButton');

    constructor() {
        afterNextRender(() => {
            const other = this.other();
            if (other) {
                this.found.set(other);
                this.url.set(other.url);
                setTimeout(() => this.mergeButton()?.nativeElement.focus());
            } else {
                this.link().nativeElement.focus();
            }
        });
    }

    protected async find(): Promise<void> {
        this.busy.set(true);
        this.error.set(null);
        try {
            const other = await this.api.findWork(this.url());
            if (other.id === this.work().id) {
                this.error.set('That is this work.');
            } else {
                this.found.set(other);
            }
        } catch (e) {
            const status = e instanceof HttpErrorResponse ? e.status : 0;
            this.error.set(
                status === 400 ? 'Not a link to a Pixiv artwork or an X post.'
                : status === 404 ? 'That work is not in your library. Save it first (Like or Later), then merge.'
                : 'Couldn’t look it up. Try again.',
            );
        } finally {
            this.busy.set(false);
        }
    }

    protected async merge(): Promise<void> {
        const other = this.found();
        if (!other) return;
        this.busy.set(true);
        this.error.set(null);
        try {
            this.merged.emit(await this.api.mergeWorks([this.work().id, other.id]));
        } catch (e) {
            const status = e instanceof HttpErrorResponse ? e.status : 0;
            this.error.set(status === 409 ? 'These are already one work.' : 'Couldn’t merge. Try again.');
        } finally {
            this.busy.set(false);
        }
    }
}

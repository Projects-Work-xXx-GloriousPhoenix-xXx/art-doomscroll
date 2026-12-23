import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, afterNextRender, inject, input, output, signal, viewChild } from '@angular/core';
import { MergeResult, Work } from '../../core/api.models';
import { LibraryApi } from '../../core/library-api';
import { ProxiedImagePipe } from '../proxied-image.pipe';
import { SourceIconsComponent } from '../source-icons/source-icons.component';
import { copyName } from '../source-icons/work-links';

// Report duplicate (docs/duplicates.md, step 1): paste the link of the same work on another platform (or another
// post of it); found in my library, the two become one work there. Only my library changes. For a merged work it
// also lists its copies, each with Split off (POST /works/{id}/split).
@Component({
    selector: 'app-merge-dialog',
    imports: [ProxiedImagePipe, SourceIconsComponent],
    host: { '(document:keydown.escape)': 'closed.emit()' },
    template: `
        <div class="backdrop" (click)="closed.emit()"></div>
        <div class="dialog" role="dialog" aria-modal="true" aria-labelledby="merge-title">
            <h2 id="merge-title">{{ work().sources.length > 1 ? 'Copies of this work' : 'Report duplicate' }}</h2>
            @if (work().sources.length > 1) {
                <ul class="copies" aria-label="Merged copies">
                    @for (source of work().sources; track source.id; let first = $first) {
                        <li>
                            <app-source-icons [sources]="[{ platform: source.platform, url: source.url, label: copyName(work(), source) }]" />
                            <a [href]="source.url" target="_blank" rel="noopener" [title]="source.title ?? ''">{{ copyName(work(), source) }}</a>
                            <span class="status-badge" [attr.data-status]="source.status">{{ source.status }}</span>
                            @if (first) { <span class="main-tag" title="The tile shows and opens this copy">main</span> }
                            <button type="button" class="split" [disabled]="busy()" title="Take this copy out: a work of its own again, with its status" (click)="split(source.id)">Split off</button>
                        </li>
                    }
                </ul>
            }
            <p class="hint">{{ work().sources.length > 1 ? 'Another copy?' : 'The same work saved twice?' }} Merge them into one work in your library: paste the link of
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
    protected readonly copyName = copyName;
    readonly work = input.required<Work>();
    // The other copy, when it was picked in the library: only Merge is left.
    readonly other = input<Work | null>(null);
    // "Pick it in the library": the page closes the dialog and lets the user click the other tile.
    readonly pick = output<void>();
    readonly merged = output<MergeResult>();
    // A copy was split off (the result can be undone like a merge).
    readonly splitOff = output<MergeResult>();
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

    protected async split(sourceId: string): Promise<void> {
        this.busy.set(true);
        this.error.set(null);
        try {
            this.splitOff.emit(await this.api.splitWork(sourceId));
        } catch {
            this.error.set('Couldn’t split it off. Try again.');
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

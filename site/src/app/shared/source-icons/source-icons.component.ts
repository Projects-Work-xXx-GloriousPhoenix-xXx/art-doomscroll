import { Component, ElementRef, computed, inject, input, signal } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';

export interface SourceLink {
    platform: string;
    url: string;
    // Tooltip and menu text: "Pixiv · Liked", "X @handle".
    label: string;
}

// Show at most this many icons; the rest go behind "+N".
const MAX_ICONS = 3;

// A merged work's sources or a merged artist's profiles as small round icons in the platforms' colors (P on Pixiv
// blue, the X logo on black, a box on Danbooru's dark blue, ArtStation's logo in its cyan and DeviantArt's in its green,
// both on near-black (from Simple Icons, CC0); another platform: its first letter on grey). The first is the main one (the tile or the
// name opens it). More than MAX_ICONS: the first ones and "+N", whose menu lists the rest. A line of these never
// wraps; the parent lets the text next to it shrink.
@Component({
    selector: 'app-source-icons',
    host: { '(document:click)': 'onDocumentClick($event)', '(document:keydown.escape)': 'open.set(false)' },
    template: `
        <ng-template #icon let-source>
            @if (source.platform === 'X') {
                <svg viewBox="0 0 24 24" width="9" height="9" aria-hidden="true"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>
            } @else if (source.platform === 'ArtStation') {
                <svg viewBox="0 0 24 24" width="9" height="9" aria-hidden="true"><path fill="currentColor" d="M0 17.723l2.027 3.505h.001a2.424 2.424 0 0 0 2.164 1.333h13.457l-2.792-4.838H0zm24 .025c0-.484-.143-.935-.388-1.314L15.728 2.728a2.424 2.424 0 0 0-2.142-1.289H9.419L21.598 22.54l1.92-3.325c.378-.637.482-.919.482-1.467zm-11.129-3.462L7.428 4.858l-5.444 9.428h10.887z" /></svg>
            } @else if (source.platform === 'DeviantArt') {
                <svg viewBox="0 0 24 24" width="9" height="9" aria-hidden="true"><path fill="currentColor" d="M19.207 4.794l.23-.43V0H15.07l-.436.44-2.058 3.925-.646.436H4.58v5.993h4.04l.36.436-4.175 7.98-.24.43V24H8.93l.436-.44 2.07-3.925.644-.436h7.35v-5.993h-4.05l-.36-.438 4.186-7.977z" /></svg>
            } @else if (source.platform === 'Danbooru') {
                <!-- Danbooru's mark, a box (drawn here, not copied). -->
                <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true"><g stroke="#2a1a0e" stroke-width="1" stroke-linejoin="round"><path fill="#a27a55" d="M2.5 6h8v8h-8z" /><path fill="#8a6545" d="M2.5 6l3-3.5h8l-3 3.5z" /><path fill="#6f4f34" d="M10.5 6l3-3.5v8l-3 3.5z" /></g></svg>
            } @else {
                {{ source.platform.charAt(0) }}
            }
        </ng-template>
        @for (source of shown(); track source.url; let first = $first) {
            <a
                class="icon"
                [href]="source.url"
                target="_blank"
                rel="noopener"
                [attr.data-platform]="source.platform"
                [title]="source.label + (first ? ' · main' : '')"
                [attr.aria-label]="source.label"
            ><ng-container *ngTemplateOutlet="icon; context: { $implicit: source }" /></a>
        }
        @if (rest().length > 0) {
            <button
                type="button"
                class="icon more"
                [title]="rest().map(r => r.label).join(', ')"
                [attr.aria-label]="rest().length + ' more'"
                [attr.aria-expanded]="open()"
                (click)="open.set(!open())"
            >+{{ rest().length }}</button>
            @if (open()) {
                <div class="menu" role="menu">
                    @for (source of rest(); track source.url) {
                        <a role="menuitem" [href]="source.url" target="_blank" rel="noopener" (click)="open.set(false)">
                            <span class="icon" [attr.data-platform]="source.platform"><ng-container *ngTemplateOutlet="icon; context: { $implicit: source }" /></span>
                            {{ source.label }}
                        </a>
                    }
                </div>
            }
        }
    `,
    imports: [NgTemplateOutlet],
    styles: `
        :host { position: relative; flex: 0 0 auto; display: flex; gap: 3px; }
        .icon {
            display: inline-flex;
            flex: 0 0 auto;
            align-items: center;
            justify-content: center;
            width: 16px;
            height: 16px;
            padding: 0;
            border: 0;
            border-radius: 50%;
            background: #3a3a3a;
            color: #ddd;
            font-family: inherit;
            font-size: 10px;
            font-weight: 600;
            line-height: 1;
            text-decoration: none;
        }
        .icon[data-platform='Pixiv'] { background: #0096fa; color: #fff; }
        .icon[data-platform='X'] { background: #000; color: #fff; }
        .icon[data-platform='Danbooru'] { background: #1f2131; color: #fff; }
        .icon[data-platform='ArtStation'] { background: #171a1f; color: #13aff0; }
        .icon[data-platform='DeviantArt'] { background: #06070d; color: #05cc47; }
        a.icon:hover, .more:hover { filter: brightness(1.25); }
        .more { width: auto; min-width: 16px; padding: 0 4px; border-radius: 8px; background: #2a2a2a; color: #bbb; cursor: pointer; }
        .menu {
            position: absolute;
            right: 0;
            bottom: calc(100% + 6px);
            z-index: 20;
            display: flex;
            flex-direction: column;
            min-width: 160px;
            padding: 4px;
            border: 1px solid #333;
            border-radius: 8px;
            background: #1c1c1c;
            box-shadow: 0 6px 20px rgba(0, 0, 0, 0.5);
        }
        .menu a {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 5px 8px;
            border-radius: 6px;
            color: #ddd;
            font-size: 12px;
            text-decoration: none;
            white-space: nowrap;
        }
        .menu a:hover { background: #2a2a2a; color: #fff; }
    `,
})
export class SourceIconsComponent {
    private readonly host = inject(ElementRef<HTMLElement>).nativeElement as HTMLElement;
    readonly sources = input.required<SourceLink[]>();

    protected readonly open = signal(false);
    protected readonly shown = computed(() => this.sources().slice(0, MAX_ICONS));
    protected readonly rest = computed(() => this.sources().slice(MAX_ICONS));

    protected onDocumentClick(event: MouseEvent): void {
        if (this.open() && !this.host.contains(event.target as Node)) this.open.set(false);
    }
}

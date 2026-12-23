import { Component, ElementRef, computed, inject, input, signal } from '@angular/core';
import { PlatformIconComponent } from './platform-icon.component';

export interface SourceLink {
    platform: string;
    url: string;
    // Tooltip and menu text: "Pixiv · Liked", "X @handle".
    label: string;
}

// Show at most this many icons; the rest go behind "+N".
const MAX_ICONS = 3;

// A merged work's sources or a merged artist's profiles as small round icons in the platforms' colors
// (PlatformIconComponent). The first is the main one (the tile or the name opens it). More than MAX_ICONS: the first ones and "+N", whose menu lists the rest. A line of these never
// wraps; the parent lets the text next to it shrink.
@Component({
    selector: 'app-source-icons',
    host: { '(document:click)': 'onDocumentClick($event)', '(document:keydown.escape)': 'open.set(false)' },
    template: `
        @for (source of shown(); track source.url; let first = $first) {
            <a
                class="link"
                [href]="source.url"
                target="_blank"
                rel="noopener"
                [title]="source.label + (first ? ' · main' : '')"
                [attr.aria-label]="source.label"
            ><app-platform-icon [platform]="source.platform" /></a>
        }
        @if (rest().length > 0) {
            <button
                type="button"
                class="more"
                [title]="rest().map(r => r.label).join(', ')"
                [attr.aria-label]="rest().length + ' more'"
                [attr.aria-expanded]="open()"
                (click)="open.set(!open())"
            >+{{ rest().length }}</button>
            @if (open()) {
                <div class="menu" role="menu">
                    @for (source of rest(); track source.url) {
                        <a role="menuitem" [href]="source.url" target="_blank" rel="noopener" (click)="open.set(false)">
                            <app-platform-icon [platform]="source.platform" />
                            {{ source.label }}
                        </a>
                    }
                </div>
            }
        }
    `,
    imports: [PlatformIconComponent],
    styles: `
        :host { position: relative; flex: 0 0 auto; display: flex; gap: 3px; }
        .link { display: inline-flex; text-decoration: none; }
        .link:hover, .more:hover { filter: brightness(1.25); }
        .more {
            height: 16px;
            min-width: 16px;
            padding: 0 4px;
            border: 0;
            border-radius: 8px;
            background: #2a2a2a;
            color: #bbb;
            font-family: inherit;
            font-size: 10px;
            font-weight: 600;
            line-height: 1;
            cursor: pointer;
        }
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

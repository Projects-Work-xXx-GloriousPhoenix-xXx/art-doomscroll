import { Component, computed, input } from '@angular/core';

// Drawn icons instead of characters ("♥", "⏱"), which look different in every font and may turn into an emoji. On a
// 16×16 box, in the text's color and as tall as the text; `fill`: a solid shape, the others are lines. The extension
// has the same ones (extension/utils/icons.ts).
const ICONS = {
    heart: { fill: true, d: 'M8 14C3.6 11 1.5 8.5 1.5 5.8A3.5 3.5 0 0 1 8 4.1a3.5 3.5 0 0 1 6.5 1.7C14.5 8.5 12.4 11 8 14z' },
    star: { fill: true, d: 'M8 1.5l2 4.2 4.6.6-3.4 3.2.9 4.5L8 11.8 3.9 14l.9-4.5L1.4 6.3 6 5.7z' },
    dot: { fill: true, d: 'M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0z' },
    clock: { fill: false, d: 'M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0zM8 4.7V8l2.3 1.5' },
    cross: { fill: false, d: 'M4 4l8 8M12 4l-8 8' },
    check: { fill: false, d: 'M3 8.5l3.3 3.3L13 4.5' },
    copies: { fill: false, d: 'M3.5 2h5A1.5 1.5 0 0 1 10 3.5v5A1.5 1.5 0 0 1 8.5 10h-5A1.5 1.5 0 0 1 2 8.5v-5A1.5 1.5 0 0 1 3.5 2zM7.5 6h5A1.5 1.5 0 0 1 14 7.5v5a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 6 12.5v-5A1.5 1.5 0 0 1 7.5 6z' },
    pencil: { fill: false, d: 'M3 13l.6-2.9L10.8 3a1.4 1.4 0 0 1 2 0l.2.2a1.4 1.4 0 0 1 0 2l-7.1 7.2z' },
    bin: { fill: false, d: 'M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5' },
    back: { fill: false, d: 'M10 3.5L5.5 8l4.5 4.5' },
    forward: { fill: false, d: 'M6 3.5L10.5 8 6 12.5' },
    up: { fill: false, d: 'M4 10l4-4 4 4' },
    down: { fill: false, d: 'M4 6l4 4 4-4' },
};

export type IconName = keyof typeof ICONS;

@Component({
    selector: 'app-icon',
    host: { 'aria-hidden': 'true' },
    template: `
        <svg viewBox="0 0 16 16" width="1em" height="1em">
            @if (icon().fill) {
                <path [attr.d]="icon().d" fill="currentColor" />
            } @else {
                <path [attr.d]="icon().d" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" />
            }
        </svg>
    `,
    styles: `
        :host { display: inline-flex; flex: none; vertical-align: -0.125em; }
    `,
})
export class IconComponent {
    readonly name = input.required<IconName>();
    protected readonly icon = computed(() => ICONS[this.name()]);
}

import { Directive, ElementRef, afterRenderEffect, inject, input } from '@angular/core';

// Shows text cut in the middle so it fits the element's width: "VeryLongNicknameVer…ame".
// Same idea as the extension popup. The element needs a width limit (max-width), white-space: nowrap and
// overflow: hidden; the full text goes to the title attribute.
@Directive({
    selector: '[appFitMiddle]',
    host: { '[attr.title]': 'text()' },
})
export class FitMiddleDirective {
    readonly text = input.required<string>({ alias: 'appFitMiddle' });
    readonly tail = input(3);

    private readonly el = inject<ElementRef<HTMLElement>>(ElementRef);

    constructor() {
        // After rendering, so the element has its width; reruns when the text changes.
        afterRenderEffect(() => fitMiddle(this.el.nativeElement, this.text(), this.tail()));
    }
}

function fitMiddle(el: HTMLElement, text: string, tail: number): void {
    const chars = [...text];
    el.textContent = text;
    if (el.scrollWidth <= el.clientWidth || chars.length <= tail + 1) return;

    const build = (head: number) => chars.slice(0, head).join('') + '…' + chars.slice(-tail).join('');
    let lo = 1;
    let hi = chars.length - tail - 1;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        el.textContent = build(mid);
        if (el.scrollWidth <= el.clientWidth) lo = mid;
        else hi = mid - 1;
    }
    el.textContent = build(lo);
}

const SVG = 'http://www.w3.org/2000/svg';

// Drawn, not typed: a "♥", "⏱" or "×" character looks different in every font, sits off the middle and may turn into
// an emoji. On a 16×16 box, in the text's color; `fill`: a solid shape, the others are lines. The site has the same
// ones (site/src/app/shared/icon/icon.component.ts).
const ICONS = {
    heart: { fill: true, d: 'M8 14C3.6 11 1.5 8.5 1.5 5.8A3.5 3.5 0 0 1 8 4.1a3.5 3.5 0 0 1 6.5 1.7C14.5 8.5 12.4 11 8 14z' },
    star: { fill: true, d: 'M8 1.5l2 4.2 4.6.6-3.4 3.2.9 4.5L8 11.8 3.9 14l.9-4.5L1.4 6.3 6 5.7z' },
    clock: { d: 'M14 8A6 6 0 1 1 2 8a6 6 0 0 1 12 0zM8 4.7V8l2.3 1.5' },
    cross: { d: 'M4 4l8 8M12 4l-8 8' },
    plus: { d: 'M8 3v10M3 8h10' },
    check: { d: 'M3 8.5l3.3 3.3L13 4.5' },
    warning: { d: 'M8 2.5l6.2 11H1.8zM8 6.5v3M8 11.5v.1' },
    undo: { d: 'M5.5 3l-3 3 3 3M2.5 6h7a3.7 3.7 0 0 1 0 7.5H6' },
    copies: { d: 'M3.5 2h5A1.5 1.5 0 0 1 10 3.5v5A1.5 1.5 0 0 1 8.5 10h-5A1.5 1.5 0 0 1 2 8.5v-5A1.5 1.5 0 0 1 3.5 2zM7.5 6h5A1.5 1.5 0 0 1 14 7.5v5a1.5 1.5 0 0 1-1.5 1.5h-5A1.5 1.5 0 0 1 6 12.5v-5A1.5 1.5 0 0 1 7.5 6z' },
    keyboard: { d: 'M2.5 3.5h11a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1zM4.5 6.5h.01M6.8 6.5h.01M9.2 6.5h.01M11.5 6.5h.01M5 9.7h6' },
    left: { d: 'M13 8H3M7 4L3 8l4 4' },
    right: { d: 'M3 8h10M9 4l4 4-4 4' },
    down: { d: 'M4 6l4 4 4-4' },
    forward: { d: 'M6 3.5L10.5 8 6 12.5' },
} satisfies Record<string, { d: string; fill?: boolean }>;

export type IconName = keyof typeof ICONS;

// An icon built from nodes (Firefox's add-on linter flags values put into innerHTML). No size: as tall as the text
// it stands in.
export function icon(name: IconName, size?: number): SVGSVGElement {
    const { d, fill }: { d: string; fill?: boolean } = ICONS[name];
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', size ? String(size) : '1em');
    svg.setAttribute('height', size ? String(size) : '1em');
    svg.setAttribute('aria-hidden', 'true');
    if (!size) {
        svg.style.verticalAlign = '-0.125em';
        svg.style.flex = 'none';
    }
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', fill ? 'currentColor' : 'none');
    if (!fill) {
        path.setAttribute('stroke', 'currentColor');
        path.setAttribute('stroke-width', '1.6');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
    }
    svg.append(path);
    return svg;
}

// Labels are written with these characters ("♥ Like"), which is also how they read in a tooltip; on the page each is
// drawn. The arrows carry meaning of their own, so a screen reader gets their names.
const DRAWN: Record<string, { name: IconName; label?: string }> = {
    '♥': { name: 'heart' },
    '★': { name: 'star' },
    '⏱': { name: 'clock' },
    '✕': { name: 'cross' },
    '✓': { name: 'check' },
    '⚠': { name: 'warning' },
    '⌨': { name: 'keyboard' },
    '▾': { name: 'down' },
    '›': { name: 'forward' },
    '←': { name: 'left', label: 'Left arrow' },
    '→': { name: 'right', label: 'Right arrow' },
};
const DRAWN_CHARS = new RegExp(`([${Object.keys(DRAWN).join('')}])`);

// A label as nodes, its icon characters drawn.
export function iconText(text: string): Node[] {
    return text.split(DRAWN_CHARS).filter((part) => part !== '').map((part) => {
        const drawn = DRAWN[part];
        if (!drawn) return document.createTextNode(part);
        const svg = icon(drawn.name);
        if (drawn.label) {
            svg.removeAttribute('aria-hidden');
            svg.setAttribute('role', 'img');
            svg.setAttribute('aria-label', drawn.label);
        }
        return svg;
    });
}

// The same for a whole template already on the page.
export function drawIcons(root: Node): void {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const found: Text[] = [];
    while (walker.nextNode()) {
        const node = walker.currentNode as Text;
        if (DRAWN_CHARS.test(node.data)) found.push(node);
    }
    for (const node of found) node.replaceWith(...iconText(node.data));
}

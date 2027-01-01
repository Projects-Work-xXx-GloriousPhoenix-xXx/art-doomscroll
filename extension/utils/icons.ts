const SVG = 'http://www.w3.org/2000/svg';

// Drawn, not typed: a "×" or "+" character sits off the middle, differently in every font.
const PATHS = {
    cross: 'M4 4l8 8M12 4l-8 8',
    plus: 'M8 3v10M3 8h10',
};

// An icon in the text's color, built from nodes (Firefox's add-on linter flags values put into innerHTML).
export function icon(name: keyof typeof PATHS, size: number): SVGSVGElement {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', PATHS[name]);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '1.6');
    path.setAttribute('stroke-linecap', 'round');
    svg.append(path);
    return svg;
}

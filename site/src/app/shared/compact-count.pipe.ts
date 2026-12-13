import { Pipe, PipeTransform } from '@angular/core';

// A count short enough for a tab or a tile: whole up to 9999, then four significant digits with K, M, B
// (12345 → 12.35K, 1234567 → 1.235M). The extension's popup does the same (entrypoints/popup/main.ts).
const COMPACT = new Intl.NumberFormat('en', { notation: 'compact', maximumSignificantDigits: 4 });

export function compactCount(n: number): string {
    return n < 10_000 ? String(n) : COMPACT.format(n);
}

@Pipe({ name: 'compactCount' })
export class CompactCountPipe implements PipeTransform {
    transform(n: number): string {
        return compactCount(n);
    }
}

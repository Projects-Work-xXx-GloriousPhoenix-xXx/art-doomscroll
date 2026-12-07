import { isKana, toHiragana, toKatakana } from 'wanakana';

// A query typed in romaji also searches for its kana spellings: "mi" → ["mi", "み", "ミ"].
// Kana variants are added only when the whole query converts, so "rem" (れm) or "night city" stay as typed.
// Kanji cannot be derived from romaji. The API matches any of the variants (repeated ?search=).
export function searchVariants(query: string): string[] {
    const text = query.trim();
    if (!text) return [];

    const variants = new Set([text]);
    if (/[a-z]/i.test(text)) {
        const romaji = text.toLowerCase();
        for (const kana of [toHiragana(romaji), toKatakana(romaji)]) {
            if (isKana(kana.replace(/\s+/g, ''))) variants.add(kana);
        }
    }
    return [...variants];
}

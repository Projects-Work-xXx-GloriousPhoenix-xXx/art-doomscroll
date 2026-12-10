// Helpers for page-level hotkeys (paginator arrows, refresh R, status tabs).

// A key typed into a field belongs to the field: arrows move the caret, letters are text.
export function isTyping(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

// Hotkeys are plain keys only: with a modifier the key is a browser or text shortcut (Alt+← Back, Ctrl+R reload).
export function hasModifier(event: KeyboardEvent): boolean {
    return event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
}

// A one-shot letter hotkey: no modifier, not typed into a field, not the key held down (auto-repeat).
export function isPlainPress(event: KeyboardEvent): boolean {
    return !event.repeat && !hasModifier(event) && !isTyping(event.target);
}

// Ctrl+Z (Cmd+Z on a Mac) outside a field: undo the latest removal. In a field it stays the field's own undo.
export function isUndoPress(event: KeyboardEvent): boolean {
    return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && isLetter(event, 'z')
        && !isTyping(event.target);
}

// Matches a letter by its physical key (event.code), so it works in any keyboard layout (Cyrillic too).
export function isLetter(event: KeyboardEvent, letter: string): boolean {
    return event.code === `Key${letter.toUpperCase()}`;
}

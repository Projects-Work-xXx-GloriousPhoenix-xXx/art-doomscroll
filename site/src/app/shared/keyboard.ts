// Helpers for page-level hotkeys (paginator arrows, refresh R).

// A key typed into a field belongs to the field: arrows move the caret, letters are text.
export function isTyping(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

// Hotkeys are plain keys only: with a modifier the key is a browser or text shortcut (Alt+← Back, Ctrl+R reload).
export function hasModifier(event: KeyboardEvent): boolean {
    return event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
}

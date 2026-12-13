import { DestroyRef, inject } from '@angular/core';

// Calls closer together than this count as one (focus and visibilitychange often come together).
const MIN_GAP_MS = 2000;

// Runs fn whenever you come back to the page, until the component is destroyed: the browser tab comes back into view
// (visibilitychange) or its window gets the focus again (two windows side by side are both visible, so only focus
// tells). For pages whose data changes elsewhere (another tab or window, the extension, other people): they load
// again when you come back. Call in a constructor (an injection context).
export function onTabVisible(fn: () => void): void {
    let last = 0;
    const run = () => {
        if (document.visibilityState !== 'visible') return;
        const now = Date.now();
        if (now - last < MIN_GAP_MS) return;
        last = now;
        fn();
    };
    document.addEventListener('visibilitychange', run);
    window.addEventListener('focus', run);
    inject(DestroyRef).onDestroy(() => {
        document.removeEventListener('visibilitychange', run);
        window.removeEventListener('focus', run);
    });
}

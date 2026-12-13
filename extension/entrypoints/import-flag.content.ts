// "Import from ArtStation" and "Import from DeviantArt" open the site with #art-doomscroll-import. Its app may
// rewrite the address while it starts, before the main content script (document_idle) looks at it, and the fragment
// is gone. So this one runs first and leaves a note for the tab in sessionStorage; artstation.content.ts and
// deviantart.content.ts open the dialog from it.
import { IMPORT_FLAG } from '@/utils/import-flag';

export default defineContentScript({
    matches: ['*://www.artstation.com/*', '*://www.deviantart.com/*'],
    runAt: 'document_start',
    main() {
        if (location.hash === `#${IMPORT_FLAG}`) sessionStorage.setItem(IMPORT_FLAG, '1');
    },
});

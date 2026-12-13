// "Import from ArtStation" opens ArtStation with #art-doomscroll-import. ArtStation's app may rewrite the address
// while it starts, before the main content script (document_idle) looks at it, and the fragment is gone. So this
// one runs first and leaves a note for the tab in sessionStorage; artstation.content.ts opens the dialog from it.
import { IMPORT_FLAG } from '@/utils/artstation/import-flag';

export default defineContentScript({
    matches: ['*://www.artstation.com/*'],
    runAt: 'document_start',
    main() {
        if (location.hash === `#${IMPORT_FLAG}`) sessionStorage.setItem(IMPORT_FLAG, '1');
    },
});

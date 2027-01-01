import { isNotSignedIn } from '@/utils/errors';
import { sendMessage, type LookAlike } from '@/utils/messaging';
import { getState, setState } from '@/utils/state';

// Confirm Duplicates (docs/duplicates.md, step 3): works of my library with the same picture as the open work, each
// with Same (merge, as Report duplicate: utils/merge.ts) and Not same. The open work's link and thumbnail go to the
// API, which hashes the thumbnail if the catalog has no hash for it; nothing is stored until an answer.

export async function loadLookAlikes(): Promise<LookAlike[]> {
    const { work, signedOut, missing } = getState();
    if (!work || signedOut || missing) return [];
    try {
        return await sendMessage('lookAlikes', { url: work.url, thumbnailUrl: work.thumbnailUrl });
    } catch (e) {
        if (isNotSignedIn(e)) setState({ signedOut: true });
        // Optional help: no suggestions rather than an error in the way.
        return [];
    }
}

// Not same: remembered when the open work is in the catalog; otherwise only hidden on this page.
export async function answerNotSame(item: LookAlike): Promise<void> {
    const { work } = getState();
    if (!work) return;
    try {
        await sendMessage('lookAlikeNotSame', { url: work.url, otherId: item.work.id });
    } catch (e) {
        if (isNotSignedIn(e)) setState({ signedOut: true });
    }
}

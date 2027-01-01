import { showToast } from '@/components/toast/toast';
import { removeWork, setWorkStatus } from '@/utils/actions';
import { isNotSignedIn } from '@/utils/errors';
import { sendMessage, type FoundWork } from '@/utils/messaging';
import { getState, setState } from '@/utils/state';
import { isUndoTarget, offerUndo } from '@/utils/undo';

// Report duplicate from the panel (docs/duplicates.md, step 1): the open work and another copy of it in my library,
// found by its link, become one work in my library. Only my library changes; Undo (the undo bar, Ctrl+Z) splits them
// again. For an open work already merged, its other copies with Split off (undone the same way).

export type FindOutcome = { kind: 'found'; work: FoundWork } | { kind: 'error'; message: string };

export async function findOtherCopy(url: string): Promise<FindOutcome> {
    const { work, save } = getState();
    try {
        const result = await sendMessage('findWork', { url: url.trim() });
        if (result.kind === 'notLink') return { kind: 'error', message: 'Not a link to a Pixiv artwork, an X post, a Danbooru post, an ArtStation project or a DeviantArt deviation.' };
        if (result.kind === 'notSaved') {
            return { kind: 'error', message: 'That work is not in your library. Save it there first (Like or Later).' };
        }
        const other = result.work;
        if (other.platform === work?.platform && other.url === work.url) {
            return { kind: 'error', message: 'That is this work.' };
        }
        if (save.kind === 'saved' && other.sources.some((s) => s.id === save.workId)) {
            return { kind: 'error', message: 'Already one work in your library.' };
        }
        return { kind: 'found', work: other };
    } catch (e) {
        if (isNotSignedIn(e)) setState({ signedOut: true });
        return { kind: 'error', message: 'Couldn’t look it up. Try again.' };
    }
}

export type CopySource = FoundWork['sources'][number];

// The open work's other copies in my library (it must be saved; none when not merged). Found by its own link.
export async function loadCopies(): Promise<CopySource[]> {
    const { work, save } = getState();
    if (!work || save.kind !== 'saved') return [];
    try {
        const result = await sendMessage('findWork', { url: work.url });
        if (result.kind !== 'found') return [];
        return result.work.sources.filter((s) => s.id !== save.workId);
    } catch {
        return [];
    }
}

// Takes that copy out of the open work's merged work. Returns an error message, or null when done.
export async function splitCopy(copy: CopySource): Promise<string | null> {
    const { work } = getState();
    if (!work) return 'No work open.';
    try {
        const { mergeId } = await sendMessage('splitWork', { workId: copy.id });
        const where = copy.platform === work.platform ? 'the other copy' : `the ${copy.platform} copy`;
        offerUndo({
            kind: 'work',
            externalId: work.externalId,
            text: `Split off ${where}`,
            async revert() {
                try {
                    await sendMessage('undoMerge', { mergeId });
                } catch (e) {
                    showToast({ kind: 'error', title: 'Split not undone', subtitle: String(e) });
                }
            },
        });
        showToast({
            key: `work:${work.externalId}`,
            kind: 'undone',
            icon: 'copies',
            heading: 'Split off',
            title: work.title || 'Untitled',
            subtitle: `${where} is a work of its own again`,
        });
        return null;
    } catch (e) {
        if (isNotSignedIn(e)) {
            setState({ signedOut: true });
            return 'Signed out.';
        }
        return 'Couldn’t split it off. Try again.';
    }
}

// The open work is saved first if it is not yet, with the other copy's status (so the merge has no conflict).
// Returns an error message, or null when merged.
export async function mergeWithOpen(other: FoundWork): Promise<string | null> {
    const { work } = getState();
    if (!work) return 'No work open.';
    const externalId = work.externalId;

    let save = getState().save;
    const newlySaved = save.kind !== 'saved';
    if (newlySaved) {
        await setWorkStatus(other.status, 'extension', false);
        save = getState().save;
        if (save.kind !== 'saved') return save.kind === 'error' ? save.message : 'Couldn’t save this work.';
    }
    if (save.kind !== 'saved') return 'Couldn’t save this work.';
    const workId = save.workId;

    try {
        const merge = await sendMessage('mergeWorks', { workIds: [workId, other.id] });
        const where = other.platform === work.platform ? 'another copy' : `the ${other.platform} copy`;
        offerUndo({
            kind: 'work',
            externalId,
            text: `Merged with ${where}`,
            async revert() {
                try {
                    await sendMessage('undoMerge', { mergeId: merge.mergeId });
                } catch (e) {
                    showToast({ kind: 'error', title: 'Merge not undone', subtitle: String(e) });
                    return;
                }
                // Saved only for the merge: undoing it removes the work again.
                if (newlySaved && isUndoTarget('work', externalId)) await removeWork(false);
            },
        });
        showToast({
            key: `work:${externalId}`,
            kind: 'undone',
            icon: 'copies',
            heading: 'Merged',
            title: other.title || 'Untitled',
            subtitle: merge.conflict
                ? `with ${where} · statuses differ: pick one on the site (Conflicts)`
                : `with ${where} · one work in your library`,
            // Only from the same platform: the page may not load another platform's images.
            imageUrl: other.platform === work.platform ? other.thumbnailUrl ?? undefined : undefined,
        });
        return null;
    } catch (e) {
        if (isNotSignedIn(e)) {
            setState({ signedOut: true });
            return 'Signed out.';
        }
        return String(e).includes('409') ? 'Already one work in your library.' : 'Couldn’t merge. Try again.';
    }
}

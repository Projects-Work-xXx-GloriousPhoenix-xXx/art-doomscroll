import type { ToastInput } from '@/components/toast/toast';
import type { WorkPayload } from '@/utils/pixiv/api';
import type { WorkStatus } from '@/utils/types';

// A saved work's toast: its title (or "Untitled"), "by <artist>", the thumbnail.
export function workToast(work: WorkPayload, status: WorkStatus, changed: boolean): ToastInput {
    const by = work.artist.displayName ?? work.artist.handle;
    return {
        kind: 'work',
        status,
        changed,
        title: work.title || 'Untitled',
        subtitle: by ? `by ${by}` : undefined,
        imageUrl: work.thumbnailUrl,
    };
}

// A taken back action on the site: the library is not touched, so the toast says it keeps the work or artist.
export function workUndoneToast(work: WorkPayload, heading: string): ToastInput {
    const by = work.artist.displayName ?? work.artist.handle;
    return {
        kind: 'undone',
        icon: '↺',
        heading,
        title: work.title || 'Untitled',
        subtitle: by ? `by ${by} · library unchanged` : 'Library unchanged',
        imageUrl: work.thumbnailUrl,
    };
}

export function artistLine(artist: WorkPayload['artist']): string | undefined {
    return artist.handle ? `@${artist.handle}` : undefined;
}

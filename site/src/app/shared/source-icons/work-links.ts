import { Work, WorkSource } from '../../core/api.models';
import { SourceLink } from './source-icons.component';

// An X post's text is its title: only the start fits a tooltip.
const MAX_TITLE = 60;

// "Pixiv", or "Pixiv · its title" when the merged work has several copies there (a comic in three languages).
export function copyName(work: Work, source: WorkSource): string {
    const alone = work.sources.filter((s) => s.platform === source.platform).length < 2;
    if (alone || !source.title) return source.platform;
    const title = source.title.length > MAX_TITLE ? source.title.slice(0, MAX_TITLE).trimEnd() + '…' : source.title;
    return `${source.platform} · ${title}`;
}

// A work's copies for app-source-icons, the main first: "Pixiv · Liked", "Pixiv · its title · Liked".
export function workLinks(work: Work): SourceLink[] {
    return work.sources.map((s) => ({ platform: s.platform, url: s.url, label: `${copyName(work, s)} · ${s.status}` }));
}

import { booleanAttribute, Component, input } from '@angular/core';
import { MediaType } from '../../core/api.models';

// The work's media type over a thumbnail: a pill like the status badge, "▶ Video" or "⟳ Animation" (Pixiv's ugoira,
// a GIF). Nothing for an image (most works). compact, or a thumbnail narrower than 190px (a `media-thumb` size
// container, so it does not run into the status badge): the icon alone in a circle. The parent positions the host
// (position: absolute in a relative thumbnail).
@Component({
    selector: 'app-media-badge',
    host: {
        '[hidden]': "type() === 'Image'",
        '[class.compact]': 'compact()',
        '[attr.data-type]': 'type()',
        '[attr.title]': 'label()',
        '[attr.aria-label]': 'label()',
        role: 'img',
    },
    template: `
        @if (type() === 'Video') {
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 3v10l8.5-5z" fill="currentColor" /></svg>
        } @else if (type() === 'Animation') {
            <svg viewBox="0 0 16 16" aria-hidden="true">
                <path d="M12.5 8a4.5 4.5 0 1 1-1.3-3.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
                <path d="M12.6 2.2v3.1H9.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
        }
        @if (!compact()) {
            <span class="text" aria-hidden="true">{{ label() }}</span>
        }
    `,
    styles: `
        :host {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            padding: 2px 8px 2px 6px;
            border-radius: 6px;
            background: rgba(15, 15, 15, 0.78);
            color: #fff;
            font-size: 12px;
            font-weight: 600;
            line-height: 1.5;
        }
        :host([hidden]) { display: none; }
        // Not the status colors (Liked pink, Queued blue): a deeper red for video, violet for animation.
        :host([data-type='Video']) { background: rgba(220, 38, 38, 0.92); }
        :host([data-type='Animation']) { background: rgba(124, 58, 237, 0.92); }
        svg { width: 12px; height: 12px; flex: none; }

        :host(.compact) {
            justify-content: center;
            width: 16px;
            height: 16px;
            padding: 0;
            border-radius: 50%;
        }
        :host(.compact) svg { width: 10px; height: 10px; }

        @container media-thumb (width < 190px) {
            :host { width: 22px; height: 22px; padding: 0; justify-content: center; border-radius: 50%; }
            .text { display: none; }
        }
    `,
})
export class MediaBadgeComponent {
    readonly type = input.required<MediaType>();
    readonly compact = input(false, { transform: booleanAttribute });

    protected label(): string {
        return this.type() === 'Video' ? 'Video' : 'Animation';
    }
}

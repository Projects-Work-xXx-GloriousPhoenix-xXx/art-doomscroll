import { Component, input } from '@angular/core';

// A platform as a small round icon in its colors: P on Pixiv blue, the X logo on black, a box on Danbooru's dark blue,
// ArtStation's logo in its cyan and DeviantArt's in its green, both on near-black (from Simple Icons, CC0); another
// platform: its first letter on grey. --platform-icon-size: 16px unless the parent sets it.
@Component({
    selector: 'app-platform-icon',
    host: { '[attr.data-platform]': 'platform()', 'aria-hidden': 'true' },
    template: `
        @if (platform() === 'X') {
            <svg viewBox="0 0 24 24" width="56%" height="56%" aria-hidden="true"><path fill="currentColor" d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg>
        } @else if (platform() === 'ArtStation') {
            <svg viewBox="0 0 24 24" width="56%" height="56%" aria-hidden="true"><path fill="currentColor" d="M0 17.723l2.027 3.505h.001a2.424 2.424 0 0 0 2.164 1.333h13.457l-2.792-4.838H0zm24 .025c0-.484-.143-.935-.388-1.314L15.728 2.728a2.424 2.424 0 0 0-2.142-1.289H9.419L21.598 22.54l1.92-3.325c.378-.637.482-.919.482-1.467zm-11.129-3.462L7.428 4.858l-5.444 9.428h10.887z" /></svg>
        } @else if (platform() === 'DeviantArt') {
            <svg viewBox="0 0 24 24" width="56%" height="56%" aria-hidden="true"><path fill="currentColor" d="M19.207 4.794l.23-.43V0H15.07l-.436.44-2.058 3.925-.646.436H4.58v5.993h4.04l.36.436-4.175 7.98-.24.43V24H8.93l.436-.44 2.07-3.925.644-.436h7.35v-5.993h-4.05l-.36-.438 4.186-7.977z" /></svg>
        } @else if (platform() === 'Danbooru') {
            <!-- Danbooru's mark, a box (drawn here, not copied). -->
            <svg viewBox="0 0 16 16" width="69%" height="69%" aria-hidden="true"><g stroke="#2a1a0e" stroke-width="1" stroke-linejoin="round"><path fill="#a27a55" d="M2.5 6h8v8h-8z" /><path fill="#8a6545" d="M2.5 6l3-3.5h8l-3 3.5z" /><path fill="#6f4f34" d="M10.5 6l3-3.5v8l-3 3.5z" /></g></svg>
        } @else {
            {{ platform().charAt(0) }}
        }
    `,
    styles: `
        :host {
            display: inline-flex;
            flex: 0 0 auto;
            align-items: center;
            justify-content: center;
            width: var(--platform-icon-size, 16px);
            height: var(--platform-icon-size, 16px);
            border-radius: 50%;
            background: #3a3a3a;
            color: #ddd;
            font-size: calc(var(--platform-icon-size, 16px) * 0.625);
            font-weight: 600;
            line-height: 1;
        }
        :host([data-platform='Pixiv']) { background: #0096fa; color: #fff; }
        :host([data-platform='X']) { background: #000; color: #fff; }
        :host([data-platform='Danbooru']) { background: #1f2131; color: #fff; }
        :host([data-platform='ArtStation']) { background: #171a1f; color: #13aff0; }
        :host([data-platform='DeviantArt']) { background: #06070d; color: #05cc47; }
    `,
})
export class PlatformIconComponent {
    readonly platform = input.required<string>();
}

import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';

// Public privacy policy (no sign-in): Google requires its link, and the home page's, to publish the OAuth app
// (Google Auth Platform → Branding). Keep it in line with what the API, the site and the extension actually store.
// Outside the shell: a small header of its own, the logo and a way back (the library signed in, else sign-in).
@Component({
    selector: 'app-privacy',
    imports: [RouterLink],
    templateUrl: './privacy.component.html',
    styleUrl: './privacy.component.scss',
})
export default class PrivacyComponent {
    protected readonly auth = inject(AuthService);
    protected readonly home = computed(() => (this.auth.user() ? '/library' : '/sign-in'));
    protected readonly email = 'prikhodjko.roman@gmail.com';
    protected readonly issuesUrl = 'https://github.com/Projects-Work-xXx-GloriousPhoenix-xXx/art-doomscroll/issues';
    protected readonly updated = '24 December 2026';
}

import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

// Public privacy policy (no sign-in): Google requires its link, and the home page's, to publish the OAuth app
// (Google Auth Platform → Branding). Keep it in line with what the API, the site and the extension actually store.
@Component({
    selector: 'app-privacy',
    imports: [RouterLink],
    templateUrl: './privacy.component.html',
    styleUrl: './privacy.component.scss',
})
export default class PrivacyComponent {
    protected readonly email = 'prikhodjko.roman@gmail.com';
    protected readonly issuesUrl = 'https://github.com/Projects-Work-xXx-GloriousPhoenix-xXx/art-doomscroll/issues';
    protected readonly updated = '10 December 2026';
}

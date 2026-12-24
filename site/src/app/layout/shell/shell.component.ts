import { Component, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { ConflictCount, DuplicateCount, ModerationCount, UnavailableCount } from '../../core/conflict-count';
import { onTabVisible } from '../../shared/on-tab-visible';
import { AccountMenuComponent } from '../account-menu/account-menu.component';

@Component({
    selector: 'app-shell',
    imports: [RouterOutlet, RouterLink, RouterLinkActive, AccountMenuComponent],
    templateUrl: './shell.component.html',
    styleUrl: './shell.component.scss',
})
export class ShellComponent {
    protected readonly auth = inject(AuthService);
    // The Conflicts link shows only while merged items have differing statuses (docs/duplicates.md).
    protected readonly conflicts = inject(ConflictCount);
    // Duplicates the same way: possible duplicates waiting for an answer.
    protected readonly duplicates = inject(DuplicateCount);
    // And works whose picture is gone from its site.
    protected readonly unavailable = inject(UnavailableCount);
    // Moderators: the review queue.
    protected readonly moderation = inject(ModerationCount);

    constructor() {
        void this.conflicts.refresh();

        // The library also changes elsewhere: works saved with the extension in another tab, an import or clearing in
        // Settings. Ask again when you come back to the tab or window and on every page change (one cheap request; the
        // server rescans only if the library changed).
        const refresh = () => {
            void this.duplicates.refresh();
            void this.unavailable.refresh();
            if (this.auth.hasRole('Moderator')) void this.moderation.refresh();
        };
        refresh();
        inject(Router).events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed())
            .subscribe(refresh);
        onTabVisible(refresh);
    }
}
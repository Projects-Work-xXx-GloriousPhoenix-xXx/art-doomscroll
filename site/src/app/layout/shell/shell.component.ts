import { Component, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { ConflictCount, DuplicateCount } from '../../core/conflict-count';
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

    constructor() {
        void this.conflicts.refresh();
        void this.duplicates.refresh();

        // The library also changes elsewhere: works saved with the extension in another tab, an import or clearing in
        // Settings. Ask again when the tab comes back into view and on every page change (one cheap request; the
        // server rescans only if the library changed).
        const refresh = () => void this.duplicates.refresh();
        inject(Router).events.pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed())
            .subscribe(refresh);
        const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
        document.addEventListener('visibilitychange', onVisible);
        inject(DestroyRef).onDestroy(() => document.removeEventListener('visibilitychange', onVisible));
    }
}
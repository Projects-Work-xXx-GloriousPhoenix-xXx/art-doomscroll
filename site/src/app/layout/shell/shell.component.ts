import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { ConflictCount } from '../../core/conflict-count';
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

    constructor() {
        void this.conflicts.refresh();
    }
}
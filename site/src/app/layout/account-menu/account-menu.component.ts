import { Component, ElementRef, computed, inject, signal } from '@angular/core';
import { AuthService } from '../../core/auth.service';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/icon/icon.component';
import { FitMiddleDirective } from '../../shared/fit-middle.directive';
import { SUPPORT_URL } from '../../core/support';

// Avatar button in the top bar; opens a small panel with the account (name, email), links to Settings, the
// privacy policy and the donation jar (Support Art Doomscroll, a new tab), and Sign out.
// Closes on a click outside, on Esc (focus goes back to the avatar) and after Sign out.
// Shown only for a signed-in user (the shell renders it inside @if (auth.user())).
@Component({
    selector: 'app-account-menu',
    imports: [IconComponent, FitMiddleDirective, RouterLink],
    host: {
        '(document:click)': 'onDocumentClick($event)',
        '(document:keydown.escape)': 'onEscape()',
    },
    templateUrl: './account-menu.component.html',
    styleUrl: './account-menu.component.scss',
})
export class AccountMenuComponent {
    protected readonly supportUrl = SUPPORT_URL;
    private readonly auth = inject(AuthService);
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

    protected readonly user = this.auth.user;
    protected readonly open = signal(false);
    // Fallback when the account has no avatar (or it fails to load): the first letter of the name.
    protected readonly initial = computed(() => this.user()?.displayName.trim().charAt(0).toUpperCase() || '?');
    protected readonly avatarFailed = signal(false);

    protected toggle(): void {
        this.open.update(open => !open);
    }

    protected signOut(): void {
        this.open.set(false);
        this.auth.signOut();
    }

    protected onDocumentClick(event: MouseEvent): void {
        if (this.open() && !this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
    }

    protected onEscape(): void {
        if (!this.open()) return;
        this.open.set(false);
        this.host.nativeElement.querySelector<HTMLButtonElement>('.avatar')?.focus();
    }
}

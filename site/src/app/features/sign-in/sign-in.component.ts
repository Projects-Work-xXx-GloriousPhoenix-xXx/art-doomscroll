import { DatePipe } from '@angular/common';
import { AfterViewInit, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService, DeletionScheduledError } from '../../core/auth.service';
import { loadGoogleIdentity } from '../../core/google-identity';

@Component({
    selector: 'app-sign-in',
    imports: [DatePipe, RouterLink],
    templateUrl: './sign-in.component.html',
    styleUrl: './sign-in.component.scss',
})
export default class SignInComponent implements AfterViewInit {
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly button = viewChild.required<ElementRef<HTMLElement>>('googleButton');

    protected readonly error = signal<string | null>(null);
    protected readonly endedReason = inject(AuthService).endedReason;
    // Just deleted in Settings: the date it will be deleted (from the navigation state).
    protected readonly deletionAt: string | null = history.state?.deletionAt ?? null;
    // A sign-in found the account scheduled for deletion: offer to restore it with the same ID token.
    protected readonly restoreOffer = signal<{ idToken: string; deletionAt: string } | null>(null);
    protected readonly restoring = signal(false);

    async ngAfterViewInit(): Promise<void> {
        if (await this.auth.ensureSession()) {
            await this.router.navigateByUrl('/library');
            return;
        }

        try {
            await loadGoogleIdentity();
        } catch {
            this.error.set('Could not load Google sign-in. Check your connection and reload the page.');
            return;
        }

        google.accounts.id.initialize({
            client_id: environment.googleClientId,
            // select_by is 'auto' or 'fedcm_auto' when Google signed in without a click.
            callback: ({ credential, select_by }) => this.onCredential(credential, !select_by.includes('auto')),
            // Automatic sign-in: a returning user (one Google account in the browser that has already signed in
            // here) gets the ID token without a click, through the browser's FedCM dialog. Otherwise the prompt
            // offers the account (One Tap) or does nothing, and the button below stays.
            auto_select: true,
            use_fedcm_for_prompt: true,
            cancel_on_tap_outside: false,
        });
        google.accounts.id.renderButton(this.button().nativeElement, {
            theme: 'filled_black',
            size: 'large',
            shape: 'pill',
            text: 'signin_with',
            type: 'standard',
            // Fixed width: the plain button and the personalized one ("Continue as …" with the last account, two
            // lines) are the same size, and long names and emails are cut by Google inside it. On a narrow phone:
            // what the card has room for (Google's minimum is 200), so the page does not scroll sideways.
            width: Math.max(200, Math.min(300, Math.floor(this.button().nativeElement.clientWidth) || 300)),
            logo_alignment: 'left',
        });

        // After an explicit Sign out, signing straight back in would undo it: disableAutoSelect turns automatic
        // sign-in off (Google keeps that in its g_state cookie) until the user signs in with the button again.
        if (history.state?.signedOut || this.auth.endedReason()) {
            google.accounts.id.disableAutoSelect();
        } else {
            google.accounts.id.prompt();
        }
    }

    protected async restore(): Promise<void> {
        const offer = this.restoreOffer();
        if (!offer) return;
        this.restoring.set(true);
        this.error.set(null);
        try {
            await this.auth.signInWithGoogle(offer.idToken, true, true);
            await this.router.navigateByUrl('/library');
        } catch {
            // Most likely the ID token expired (an hour): a new sign-in brings the offer back.
            this.restoreOffer.set(null);
            this.error.set("Couldn't restore the account. Sign in again to try once more.");
        } finally {
            this.restoring.set(false);
        }
    }

    protected cancelRestore(): void {
        this.restoreOffer.set(null);
    }

    private async onCredential(idToken: string, createAccount: boolean): Promise<void> {
        this.error.set(null);
        this.restoreOffer.set(null);
        try {
            await this.auth.signInWithGoogle(idToken, createAccount);
            await this.router.navigateByUrl('/library');
        } catch (e) {
            // Scheduled for deletion: ask, also after an automatic sign-in (restoring takes a click).
            if (e instanceof DeletionScheduledError) {
                this.restoreOffer.set({ idToken: e.idToken, deletionAt: e.deletionAt });
                return;
            }
            // A failed automatic sign-in (no account any more) is silent: the button is there.
            if (createAccount) this.error.set("Couldn't sign in. Try again.");
        }
    }
}
import { AfterViewInit, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth.service';
import { loadGoogleIdentity } from '../../core/google-identity';

@Component({
    selector: 'app-sign-in',
    imports: [RouterLink],
    templateUrl: './sign-in.component.html',
    styleUrl: './sign-in.component.scss',
})
export default class SignInComponent implements AfterViewInit {
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly button = viewChild.required<ElementRef<HTMLElement>>('googleButton');

    protected readonly error = signal<string | null>(null);
    protected readonly endedRemotely = inject(AuthService).endedRemotely;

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
            // lines) are the same size, and long names and emails are cut by Google inside it.
            width: 300,
            logo_alignment: 'left',
        });

        // After an explicit Sign out, signing straight back in would undo it: disableAutoSelect turns automatic
        // sign-in off (Google keeps that in its g_state cookie) until the user signs in with the button again.
        if (history.state?.signedOut || this.auth.endedRemotely()) {
            google.accounts.id.disableAutoSelect();
        } else {
            google.accounts.id.prompt();
        }
    }

    private async onCredential(idToken: string, createAccount: boolean): Promise<void> {
        this.error.set(null);
        try {
            await this.auth.signInWithGoogle(idToken, createAccount);
            await this.router.navigateByUrl('/library');
        } catch {
            // A failed automatic sign-in (no account any more) is silent: the button is there.
            if (createAccount) this.error.set("Couldn't sign in. Try again.");
        }
    }
}
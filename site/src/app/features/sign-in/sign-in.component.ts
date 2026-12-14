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
    // A sign-in found the account scheduled for deletion: offer to restore it with the same ID token (null: after a
    // redirect sign-in, the API keeps it in a cookie).
    protected readonly restoreOffer = signal<{ idToken: string | null; deletionAt: string } | null>(null);
    protected readonly restoring = signal(false);

    async ngAfterViewInit(): Promise<void> {
        // Back from a redirect sign-in that did not end in /library (AuthGoogleRedirect): say why, then drop the
        // query so a reload does not repeat it.
        const query = new URLSearchParams(location.search);
        const deletionScheduled = query.get('deletionScheduled');
        if (deletionScheduled) this.restoreOffer.set({ idToken: null, deletionAt: deletionScheduled });
        if (query.has('signInError')) this.error.set("Couldn't sign in. Try again.");
        if (deletionScheduled || query.has('signInError')) {
            await this.router.navigate([], { queryParams: {}, replaceUrl: true, state: history.state });
        }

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

        // iPhone and iPad: Safari's tracking prevention breaks Google's popup (a blank page that never returns), so
        // the button goes to Google and back instead: Google posts the ID token to the API (AuthGoogleRedirect),
        // which sets the session cookie and redirects to /library. No automatic sign-in there.
        const redirect = useRedirectSignIn();
        google.accounts.id.initialize(redirect ? {
            client_id: environment.googleClientId,
            ux_mode: 'redirect',
            login_uri: new URL(`${environment.apiUrl}/auth/google/redirect`, location.origin).href,
        } : {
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
        if (redirect) {
            // The button only.
        } else if (history.state?.signedOut || this.auth.endedReason()) {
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
            if (offer.idToken) await this.auth.signInWithGoogle(offer.idToken, true, true);
            else await this.auth.restoreAfterRedirect();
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

// Redirect sign-in: on iPhone and iPad (every browser there is Safari underneath; an iPad asks for the desktop site
// and says "Macintosh", but has a touch screen), or anywhere with ?redirect=1 (to try it on a computer).
function useRedirectSignIn(): boolean {
    if (new URLSearchParams(location.search).has('redirect')) return true;
    return /iPhone|iPad|iPod/.test(navigator.userAgent)
        || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

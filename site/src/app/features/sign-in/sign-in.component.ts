import { AfterViewInit, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth.service';
import { loadGoogleIdentity } from '../../core/google-identity';

@Component({
    selector: 'app-sign-in',
    templateUrl: './sign-in.component.html',
    styleUrl: './sign-in.component.scss',
})
export default class SignInComponent implements AfterViewInit {
    private readonly auth = inject(AuthService);
    private readonly router = inject(Router);
    private readonly button = viewChild.required<ElementRef<HTMLElement>>('googleButton');

    protected readonly error = signal<string | null>(null);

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
            callback: ({ credential }) => this.onCredential(credential),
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
    }

    private async onCredential(idToken: string): Promise<void> {
        this.error.set(null);
        try {
            await this.auth.signInWithGoogle(idToken);
            await this.router.navigateByUrl('/library');
        } catch {
            this.error.set("Couldn't sign in. Try again.");
        }
    }
}
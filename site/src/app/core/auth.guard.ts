import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService, Role } from './auth.service';

export const authGuard: CanActivateFn = async () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return (await auth.ensureSession()) ? true : router.createUrlTree(['/sign-in']);
};

// Pages for staff (Users for admins): others go to the library. Only hides the page: the server checks the role on
// every request anyway.
export const roleGuard = (role: Role): CanActivateFn => async () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return (await auth.ensureSession()) && auth.hasRole(role) ? true : router.createUrlTree(['/library']);
};
import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService, SKIP_AUTH } from './auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
    if (req.context.get(SKIP_AUTH) || !req.url.startsWith(environment.apiUrl)) return next(req);
    const auth = inject(AuthService);

    return from(auth.getAccessToken()).pipe(
        switchMap((token) => next(withToken(req, token))),
        catchError((error) => {
            if (!(error instanceof HttpErrorResponse) || error.status !== 401) return throwError(() => error);
            return from(auth.refresh()).pipe(
                switchMap((token) => {
                    if (!token) {
                        auth.expire();
                        return throwError(() => error);
                    }
                    return next(withToken(req, token));
                }),
            );
        }),
    );
};

function withToken(req: HttpRequest<unknown>, token: string | null): HttpRequest<unknown> {
    return token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
}
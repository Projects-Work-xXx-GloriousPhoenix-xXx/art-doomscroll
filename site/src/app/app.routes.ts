import { Routes } from '@angular/router';
import { ShellComponent } from './layout/shell/shell.component';
import { authGuard } from './core/auth.guard';

export const routes: Routes = [
    { path: 'sign-in', loadComponent: () => import('./features/sign-in/sign-in.component') },
    // Public: Google's OAuth consent screen links to it.
    { path: 'privacy', loadComponent: () => import('./features/privacy/privacy.component') },
    {
        path: '',
        component: ShellComponent,
        canActivate: [authGuard],
        children: [
            { path: '', pathMatch: 'full', redirectTo: 'library' },
            { path: 'library', loadComponent: () => import('./features/library/library.component') },
            { path: 'artists', loadComponent: () => import('./features/artists/artists.component') },
            { path: 'statistics', loadComponent: () => import('./features/stats/stats.component') },
            { path: 'settings', loadComponent: () => import('./features/settings/settings.component') },
        ],
    },
    { path: '**', redirectTo: '' },
];

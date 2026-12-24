import { Routes } from '@angular/router';
import { ShellComponent } from './layout/shell/shell.component';
import { authGuard, roleGuard } from './core/auth.guard';

export const routes: Routes = [
    { path: 'sign-in', title: 'Sign in · Art Doomscroll', loadComponent: () => import('./features/sign-in/sign-in.component') },
    // Public: Google's OAuth consent screen links to it.
    { path: 'privacy', title: 'Privacy · Art Doomscroll', loadComponent: () => import('./features/privacy/privacy.component') },
    {
        path: '',
        component: ShellComponent,
        canActivate: [authGuard],
        children: [
            { path: '', pathMatch: 'full', redirectTo: 'library' },
            { path: 'library', title: 'Library · Art Doomscroll', loadComponent: () => import('./features/library/library.component') },
            { path: 'artists', title: 'Artists · Art Doomscroll', loadComponent: () => import('./features/artists/artists.component') },
            { path: 'duplicates', title: 'Possible duplicates · Art Doomscroll', loadComponent: () => import('./features/duplicates/duplicates.component') },
            { path: 'conflicts', title: 'Conflicts · Art Doomscroll', loadComponent: () => import('./features/conflicts/conflicts.component') },
            { path: 'unavailable', title: 'Unavailable · Art Doomscroll', loadComponent: () => import('./features/unavailable/unavailable.component') },
            { path: 'statistics', title: 'Statistics · Art Doomscroll', loadComponent: () => import('./features/stats/stats.component') },
            { path: 'moderation', title: 'Moderation · Art Doomscroll', canActivate: [roleGuard('Moderator')], loadComponent: () => import('./features/moderation/moderation.component') },
            { path: 'users', title: 'Users · Art Doomscroll', canActivate: [roleGuard('Admin')], loadComponent: () => import('./features/users/users.component') },
            { path: 'settings', title: 'Settings · Art Doomscroll', loadComponent: () => import('./features/settings/settings.component') },
        ],
    },
    { path: '**', redirectTo: '' },
];

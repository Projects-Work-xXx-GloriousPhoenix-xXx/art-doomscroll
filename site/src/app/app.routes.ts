import { Routes } from '@angular/router';
import { ShellComponent } from './layout/shell/shell.component';

export const routes: Routes = [
    { path: 'sign-in', loadComponent: () => import('./features/sign-in/sign-in.component') },
    {
        path: '',
        component: ShellComponent,
        children: [
            { path: '', pathMatch: 'full', redirectTo: 'library' },
            { path: 'library', loadComponent: () => import('./features/library/library.component') },
            { path: 'artists', loadComponent: () => import('./features/artists/artists.component') },
        ],
    },
    { path: '**', redirectTo: '' },
];

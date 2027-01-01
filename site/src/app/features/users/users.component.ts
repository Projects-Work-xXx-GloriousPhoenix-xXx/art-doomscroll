import { DatePipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { IconComponent } from '../../shared/icon/icon.component';
import { AdminApi, AdminUser } from '../../core/admin-api';
import { Page } from '../../core/api.models';
import { Role } from '../../core/auth.service';

// Users (the admin only, from the account menu): everyone with their role, staff first; search by name or email.
// The admin makes moderators and takes it back in place (docs/duplicates.md, Roles); the admin role itself is not
// given here (there is one, named by the server's Admin:Email setting).
@Component({
    selector: 'app-users',
    imports: [IconComponent, DatePipe],
    templateUrl: './users.component.html',
    styleUrl: './users.component.scss',
})
export default class UsersComponent {
    private readonly api = inject(AdminApi);
    protected readonly roles: readonly Role[] = ['User', 'Moderator'];
    protected readonly search = signal('');
    protected readonly page = signal(1);
    protected readonly data = signal<Page<AdminUser> | null>(null);
    protected readonly error = signal<string | null>(null);
    protected readonly busy = signal<string | null>(null);
    private searchTimer: ReturnType<typeof setTimeout> | undefined;

    constructor() {
        void this.load();
    }

    protected onSearch(value: string): void {
        this.search.set(value);
        clearTimeout(this.searchTimer);
        this.searchTimer = setTimeout(() => {
            this.page.set(1);
            void this.load();
        }, 300);
    }

    protected go(page: number): void {
        this.page.set(page);
        void this.load();
    }

    private async load(): Promise<void> {
        try {
            this.data.set(await this.api.users(this.search(), this.page()));
            this.error.set(null);
        } catch {
            this.error.set("Couldn't load the users. Reload the page.");
        }
    }

    protected async setRole(user: AdminUser, role: Role, select: HTMLSelectElement): Promise<void> {
        if (role === user.role) return;
        this.busy.set(user.id);
        this.error.set(null);
        try {
            await this.api.setRole(user.id, role);
            const d = this.data();
            if (d) this.data.set({ ...d, items: d.items.map((u) => (u.id === user.id ? { ...u, role } : u)) });
        } catch {
            select.value = user.role;
            this.error.set(`Couldn't change the role of ${user.displayName}. Try again.`);
        } finally {
            this.busy.set(null);
        }
    }
}

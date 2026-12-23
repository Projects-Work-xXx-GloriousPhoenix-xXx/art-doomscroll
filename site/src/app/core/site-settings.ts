import { HttpClient } from '@angular/common/http';
import { computed, effect, inject, Service, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { onTabVisible } from '../shared/on-tab-visible';
import { AuthService } from './auth.service';

// What differs from the defaults; anything else in the object is kept as it is (a newer version of the site).
interface Settings {
    // Library and Artists: infinite scroll instead of pages.
    infiniteOnPhones?: boolean;
    infiniteOnComputers?: boolean;
    // Library: the last grouping chosen (checked when read: toGrouping).
    group?: string;
}

// This browser's copy, so a page opens right without waiting for the API. userId: whose it is (another account
// signed in here does not get it). dirty: changed here and not saved to the account yet.
interface Copy {
    userId: string;
    settings: Settings;
    dirty: boolean;
}

const KEY = 'site.settings';
const URL = `${environment.apiUrl}/me/site-settings`;
// A phone: also when turned sideways (a touch screen that is not high).
const PHONE = '(max-width: 600px), (pointer: coarse) and (max-height: 600px)';

// The site's settings, kept with the account (GET / PUT /me/site-settings), so they are the same in every browser.
// They are loaded after sign-in and when you come back to the tab; the last save wins.
@Service()
export class SiteSettings {
    private readonly http = inject(HttpClient);
    private readonly auth = inject(AuthService);

    private readonly copy = signal<Copy | null>(readCopy());
    private readonly phone = signal(false);
    private syncing: Promise<void> | null = null;

    private readonly settings = computed<Settings>(() => {
        const copy = this.copy();
        return copy && copy.userId === this.auth.user()?.id ? copy.settings : {};
    });
    readonly infiniteOnPhones = computed(() => this.settings().infiniteOnPhones === true);
    readonly infiniteOnComputers = computed(() => this.settings().infiniteOnComputers === true);
    readonly infinite = computed(() => (this.phone() ? this.infiniteOnPhones() : this.infiniteOnComputers()));
    readonly group = computed(() => this.settings().group);

    constructor() {
        const phone = matchMedia(PHONE);
        this.phone.set(phone.matches);
        phone.addEventListener('change', () => this.phone.set(phone.matches));

        const userId = computed(() => this.auth.user()?.id);
        effect(() => {
            if (userId()) untracked(() => this.sync());
        });
        onTabVisible(() => this.sync());
    }

    // Shown at once, then saved to the account; if that fails, again at the next sync.
    set(change: Settings): void {
        const userId = this.auth.user()?.id;
        if (!userId) return;
        this.store({ userId, settings: { ...this.settings(), ...change }, dirty: true });
        this.sync();
    }

    // One at a time: a change made meanwhile is seen by the loop in doSync.
    private sync(): void {
        this.syncing ??= this.doSync()
            // Offline or the API is down: the copy stays, and the next sync tries again.
            .catch(() => undefined)
            .finally(() => { this.syncing = null; });
    }

    private async doSync(): Promise<void> {
        const userId = this.auth.user()?.id;
        if (!userId) return;

        if (!this.unsaved(userId)) {
            const { settings } = await firstValueFrom(this.http.get<{ settings: Settings | null }>(URL));
            if (this.auth.user()?.id !== userId) return;
            // Changed here while loading: the change wins and is saved below.
            if (!this.unsaved(userId)) this.store({ userId, settings: settings ?? {}, dirty: false });
        }
        for (let copy = this.unsaved(userId); copy; copy = this.unsaved(userId)) {
            await firstValueFrom(this.http.put(URL, { settings: copy.settings }));
            if (this.copy() === copy) this.store({ ...copy, dirty: false });
        }
    }

    // Not another account's: that one is saved only when it is signed in.
    private unsaved(userId: string): Copy | null {
        const copy = this.copy();
        return copy?.dirty && copy.userId === userId && this.auth.user()?.id === userId ? copy : null;
    }

    private store(copy: Copy): void {
        this.copy.set(copy);
        try {
            localStorage.setItem(KEY, JSON.stringify(copy));
        } catch {
            // Storage off (private mode): the account still has them.
        }
    }
}

function readCopy(): Copy | null {
    try {
        const copy = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Copy | null;
        return copy && typeof copy.userId === 'string' && copy.settings && typeof copy.settings === 'object' ? copy : null;
    } catch {
        return null;
    }
}

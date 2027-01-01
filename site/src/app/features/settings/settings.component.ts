import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/icon/icon.component';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ARTIST_STATUSES, ArtistStatus, PLATFORMS, Platform, Session, Stats, WORK_STATUSES, WorkStatus } from '../../core/api.models';
import { AuthService } from '../../core/auth.service';
import { SiteSettings } from '../../core/site-settings';
import { SUPPORT_URL } from '../../core/support';
import { PlatformIconComponent } from '../../shared/source-icons/platform-icon.component';
import { describeUserAgent, timeAgo } from '../../shared/user-agent';

// GET /me/library/clear/counts: what each status would remove from the chosen platforms, and how much of the
// library is on each platform at all.
interface ClearCounts extends Stats {
    platforms: Record<Platform, number>;
}

interface ClearResult {
    worksDeleted: number;
    artistsDeleted: number;
}

interface ImportCounts {
    added: number;
    updated: number;
    unchanged: number;
    skipped: number;
}

interface ImportResult {
    dryRun: boolean;
    works: ImportCounts;
    artists: ImportCounts;
}

// Account and data: sessions (where you are signed in, sign out of other devices), export the library as JSON and
// import it back, clear works/artists by status, delete the account. Import previews first (a dry run on the server); the destructive actions ask for a confirmation in
// place (clear) or the account's email (delete). Clear waits UNDO_SECONDS before it is sent, so it can be undone.
@Component({
    selector: 'app-settings',
    imports: [IconComponent, PlatformIconComponent, DatePipe, RouterLink],
    templateUrl: './settings.component.html',
    styleUrl: './settings.component.scss',
    host: { '(window:beforeunload)': 'warnIfClearPending($event)' },
})
export default class SettingsComponent {
    protected readonly supportUrl = SUPPORT_URL;
    private readonly http = inject(HttpClient);
    private readonly auth = inject(AuthService);
    protected readonly importSites = IMPORT_SITES;
    protected readonly siteSettings = inject(SiteSettings);

    protected readonly user = this.auth.user;
    protected readonly workStatuses = WORK_STATUSES;
    protected readonly artistStatuses = ARTIST_STATUSES;
    protected readonly platforms = PLATFORMS;

    // Sessions
    protected readonly sessions = httpResource<Session[]>(() => `${environment.apiUrl}/me/sessions`);
    // The list shows this device and the most recently active others (the API sorts them so); the rest behind
    // "Show N more".
    protected readonly SESSIONS_SHOWN = 5;
    protected readonly showAllSessions = signal(false);
    protected readonly shownSessions = computed(() => {
        const list = this.sessions.value() ?? [];
        return this.showAllSessions() ? list : list.slice(0, this.SESSIONS_SHOWN);
    });
    protected readonly confirmingEndOthers = signal(false);
    protected readonly endingSession = signal<string | null>(null); // a session id, or 'others'
    protected readonly sessionsResult = signal<string | null>(null);
    protected readonly sessionsError = signal<string | null>(null);
    protected readonly otherSessions = computed(() => (this.sessions.value() ?? []).filter(s => !s.current).length);
    protected readonly describeUserAgent = describeUserAgent;
    protected readonly timeAgo = timeAgo;

    // Export
    protected readonly exporting = signal(false);
    protected readonly exportError = signal<string | null>(null);

    // Import: the parsed file waits here while the preview (dry run) is shown.
    protected readonly importFile = signal<{ name: string; data: unknown } | null>(null);
    protected readonly importPreview = signal<ImportResult | null>(null);
    protected readonly preferNewer = signal(false);
    protected readonly importing = signal(false);
    protected readonly importResult = signal<string | null>(null);
    protected readonly importError = signal<string | null>(null);
    // Drag and drop onto the Export and import card. dragenter/dragleave also fire for its children, so count them.
    protected readonly dragging = signal(false);
    private dragDepth = 0;

    // Clear library
    protected readonly clearWorks = signal<ReadonlySet<WorkStatus>>(new Set());
    protected readonly clearArtists = signal<ReadonlySet<ArtistStatus>>(new Set());
    // From which platforms; all by default. Sent as null when all are ticked (so a new platform is included too).
    protected readonly clearPlatforms = signal<ReadonlySet<Platform>>(new Set(PLATFORMS));
    private readonly chosenPlatforms = computed(() =>
        this.clearPlatforms().size === PLATFORMS.length ? null : PLATFORMS.filter(p => this.clearPlatforms().has(p)));
    // What each status would remove from the chosen platforms, counted as the server removes (every entry, so the
    // sources of a merged work one by one).
    protected readonly stats = httpResource<ClearCounts>(() => {
        const query = new URLSearchParams();
        for (const p of this.chosenPlatforms() ?? []) query.append('platforms', p);
        return `${environment.apiUrl}/me/library/clear/counts${query.size ? `?${query}` : ''}`;
    });
    // No platform ticked: nothing to remove.
    protected readonly counts = computed<Stats | undefined>(() =>
        this.clearPlatforms().size === 0 ? NO_COUNTS : this.stats.value());
    // Statuses and platforms with nothing in them are disabled (a ticked one stays enabled, so it can be unticked).
    // While the counts load, nothing is disabled.
    protected readonly emptyWorks = computed(() => new Set(WORK_STATUSES.filter(s => this.counts()?.works[s] === 0)));
    protected readonly emptyArtists = computed(() => new Set(ARTIST_STATUSES.filter(s => this.counts()?.artists[s] === 0)));
    protected readonly emptyPlatforms = computed(() =>
        new Set(PLATFORMS.filter(p => (this.stats.value()?.platforms[p] ?? 1) === 0)));
    protected readonly confirmingClear = signal(false);
    protected readonly clearing = signal(false);
    protected readonly clearResult = signal<string | null>(null);
    protected readonly clearError = signal<string | null>(null);
    protected readonly clearCounts = computed(() => {
        const stats = this.counts();
        const works = [...this.clearWorks()].reduce((sum, s) => sum + (stats?.works[s] ?? 0), 0);
        const artists = [...this.clearArtists()].reduce((sum, s) => sum + (stats?.artists[s] ?? 0), 0);
        return { works, artists };
    });
    protected readonly canClear = computed(() =>
        this.clearPlatforms().size > 0 && this.clearCounts().works + this.clearCounts().artists > 0);
    // " from Pixiv and X" when not every platform is ticked.
    protected readonly clearFrom = computed(() => {
        const platforms = this.chosenPlatforms();
        return platforms && platforms.length > 0 ? ` from ${joinAnd(platforms)}` : '';
    });
    // A confirmed clear that is not sent yet: Undo drops it; leaving the page in the app sends it at once.
    protected readonly pendingClear = signal<PendingClear | null>(null);
    private clearTimer: ReturnType<typeof setInterval> | null = null;

    // Delete account
    protected readonly deleteEmail = signal('');
    protected readonly deleting = signal(false);
    protected readonly deleteError = signal<string | null>(null);
    protected readonly emailMatches = computed(() =>
        this.deleteEmail().trim().toLowerCase() === this.user()?.email.toLowerCase());

    protected clientLabel(session: Session): string {
        return session.client === 'Extension' ? 'Extension' : session.client === 'Site' ? 'Site' : session.client ?? 'Unknown';
    }

    // The current session's own Sign out is the normal one (it also clears the cookie here).
    protected async endSession(session: Session): Promise<void> {
        if (session.current) {
            await this.auth.signOut();
            return;
        }
        await this.runSessions(session.id, async () => {
            await firstValueFrom(this.http.delete(`${environment.apiUrl}/me/sessions/${session.id}`));
            this.sessionsResult.set(`Signed out of ${this.clientLabel(session)} · ${describeUserAgent(session.userAgent)}.`);
        });
    }

    protected async endOtherSessions(): Promise<void> {
        await this.runSessions('others', async () => {
            const result = await firstValueFrom(this.http.post<{ ended: number; currentKept: boolean }>(
                `${environment.apiUrl}/me/sessions/end-others`, null));
            if (!result.currentKept) {
                await this.auth.signOut(); // an access token from before sessions: everything was ended
                return;
            }
            this.sessionsResult.set(`Signed out of ${plural(result.ended, 'other session')}.`);
        });
    }

    private async runSessions(key: string, action: () => Promise<void>): Promise<void> {
        this.endingSession.set(key);
        this.sessionsResult.set(null);
        this.sessionsError.set(null);
        try {
            await action();
        } catch {
            this.sessionsError.set("Couldn't sign out. Try again.");
        } finally {
            this.endingSession.set(null);
            this.confirmingEndOthers.set(false);
            this.sessions.reload();
        }
    }

    protected async exportLibrary(): Promise<void> {
        this.exporting.set(true);
        this.exportError.set(null);
        try {
            const blob = await firstValueFrom(this.http.get(`${environment.apiUrl}/me/export`, { responseType: 'blob' }));
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `art-doomscroll-${new Date().toISOString().slice(0, 10)}.json`;
            link.click();
            URL.revokeObjectURL(url);
        } catch {
            this.exportError.set("Couldn't export. Try again.");
        } finally {
            this.exporting.set(false);
        }
    }

    private static hasFiles(e: DragEvent): boolean {
        return e.dataTransfer?.types.includes('Files') ?? false;
    }

    protected onDragEnter(e: DragEvent): void {
        if (!SettingsComponent.hasFiles(e)) return;
        e.preventDefault();
        this.dragDepth++;
        this.dragging.set(true);
    }

    protected onDragOver(e: DragEvent): void {
        if (!SettingsComponent.hasFiles(e)) return;
        e.preventDefault(); // allows the drop
        e.dataTransfer!.dropEffect = this.importing() ? 'none' : 'copy';
    }

    protected onDragLeave(): void {
        if (this.dragDepth === 0) return;
        if (--this.dragDepth === 0) this.dragging.set(false);
    }

    protected async onDrop(e: DragEvent): Promise<void> {
        if (!SettingsComponent.hasFiles(e)) return;
        e.preventDefault(); // otherwise the browser opens the file
        this.dragDepth = 0;
        this.dragging.set(false);
        const file = e.dataTransfer!.files[0];
        if (file && !this.importing()) await this.loadImport(file);
    }

    // A file was picked: parse it and ask the server what importing it would do.
    protected async pickImport(input: HTMLInputElement): Promise<void> {
        const file = input.files?.[0];
        input.value = ''; // picking the same file again fires change again
        if (file) await this.loadImport(file);
    }

    private async loadImport(file: File): Promise<void> {
        this.importResult.set(null);
        this.importError.set(null);
        this.importPreview.set(null);
        try {
            this.importFile.set({ name: file.name, data: JSON.parse(await file.text()) });
        } catch {
            this.importFile.set(null);
            this.importError.set(`${file.name} is not a JSON file.`);
            return;
        }
        await this.runImport(true);
    }

    protected async setPreferNewer(value: boolean): Promise<void> {
        this.preferNewer.set(value);
        if (this.importFile()) await this.runImport(true);
    }

    protected cancelImport(): void {
        this.importFile.set(null);
        this.importPreview.set(null);
    }

    protected async runImport(dryRun: boolean): Promise<void> {
        const file = this.importFile();
        if (!file) return;
        this.importing.set(true);
        this.importError.set(null);
        try {
            const result = await firstValueFrom(this.http.post<ImportResult>(
                `${environment.apiUrl}/me/import`, file.data,
                { params: { dryRun, preferNewer: this.preferNewer() } }));
            if (dryRun) {
                this.importPreview.set(result);
            } else {
                this.importResult.set(importSummary(result));
                this.cancelImport();
                this.stats.reload();
            }
        } catch (e) {
            this.importError.set(e instanceof HttpErrorResponse && e.status === 400
                ? `${file.name} is not an Art Doomscroll export.`
                : "Couldn't import. Try again.");
            if (dryRun) this.cancelImport();
        } finally {
            this.importing.set(false);
        }
    }

    protected toggleWork(status: WorkStatus): void {
        this.clearWorks.update(set => toggled(set, status));
        this.resetClear();
    }

    protected toggleArtist(status: ArtistStatus): void {
        this.clearArtists.update(set => toggled(set, status));
        this.resetClear();
    }

    // "Select all" ticks every work and artist status that has something to remove (the platforms stay as they
    // are); "Select none" unticks them. Disabled when there is nothing to select.
    private readonly fullWorks = computed(() => WORK_STATUSES.filter(s => !this.emptyWorks().has(s)));
    private readonly fullArtists = computed(() => ARTIST_STATUSES.filter(s => !this.emptyArtists().has(s)));
    protected readonly nothingToSelect = computed(() =>
        this.fullWorks().length + this.fullArtists().length === 0 && this.clearWorks().size + this.clearArtists().size === 0);
    protected readonly allStatusesTicked = computed(() =>
        this.fullWorks().length + this.fullArtists().length > 0
        && this.fullWorks().every(s => this.clearWorks().has(s))
        && this.fullArtists().every(s => this.clearArtists().has(s)));

    protected toggleAllStatuses(): void {
        const all = !this.allStatusesTicked();
        this.clearWorks.set(new Set(all ? this.fullWorks() : []));
        this.clearArtists.set(new Set(all ? this.fullArtists() : []));
        this.resetClear();
    }

    protected togglePlatform(platform: Platform): void {
        this.clearPlatforms.update(set => toggled(set, platform));
        this.resetClear();
    }

    constructor() {
        // Navigating away inside the app (Library, Artists…) sends a pending clear rather than dropping it: the user
        // confirmed it. Closing or reloading the tab asks first (warnIfClearPending); if they leave anyway, nothing
        // is removed.
        inject(DestroyRef).onDestroy(() => {
            const pending = this.pendingClear();
            this.stopClearTimer();
            if (pending) void this.sendClear(pending);
        });
    }

    // Confirmed: count down, then send. The selection is copied, so changing the checkboxes meanwhile does nothing.
    protected startClear(): void {
        this.confirmingClear.set(false);
        this.clearResult.set(null);
        this.clearError.set(null);
        this.pendingClear.set({
            workStatuses: [...this.clearWorks()],
            artistStatuses: [...this.clearArtists()],
            platforms: this.chosenPlatforms(),
            from: this.clearFrom(),
            ...this.clearCounts(),
            secondsLeft: UNDO_SECONDS,
        });
        this.clearTimer = setInterval(() => {
            const pending = this.pendingClear();
            if (!pending) return this.stopClearTimer();
            if (pending.secondsLeft > 1) {
                this.pendingClear.set({ ...pending, secondsLeft: pending.secondsLeft - 1 });
                return;
            }
            this.stopClearTimer();
            this.pendingClear.set(null);
            void this.sendClear(pending);
        }, 1000);
    }

    protected undoClear(): void {
        this.stopClearTimer();
        this.pendingClear.set(null);
        this.clearResult.set('Undone: nothing was removed.');
    }

    protected warnIfClearPending(e: BeforeUnloadEvent): void {
        if (this.pendingClear()) e.preventDefault();
    }

    private stopClearTimer(): void {
        if (this.clearTimer !== null) clearInterval(this.clearTimer);
        this.clearTimer = null;
    }

    private async sendClear(pending: PendingClear): Promise<void> {
        this.clearing.set(true);
        try {
            const result = await firstValueFrom(this.http.post<ClearResult>(`${environment.apiUrl}/me/library/clear`, {
                workStatuses: pending.workStatuses,
                artistStatuses: pending.artistStatuses,
                platforms: pending.platforms,
            }));
            this.clearResult.set(`Removed ${plural(result.worksDeleted, 'work')} and ${plural(result.artistsDeleted, 'artist')}.`);
            this.clearWorks.set(new Set());
            this.clearArtists.set(new Set());
            this.stats.reload();
        } catch {
            this.clearError.set("Couldn't clear. Try again.");
        } finally {
            this.clearing.set(false);
        }
    }

    protected async deleteAccount(): Promise<void> {
        if (!this.emailMatches()) return;
        this.deleting.set(true);
        this.deleteError.set(null);
        try {
            const { deletionAt } = await firstValueFrom(this.http.delete<{ deletionAt: string }>(
                `${environment.apiUrl}/me`, { body: { email: this.deleteEmail().trim() } }));
            await this.auth.accountDeleted(deletionAt);
        } catch {
            this.deleteError.set("Couldn't delete the account. Try again.");
            this.deleting.set(false);
        }
    }

    protected plural = plural;

    private resetClear(): void {
        this.confirmingClear.set(false);
        this.clearResult.set(null);
        this.clearError.set(null);
    }
}

const UNDO_SECONDS = 10;

interface PendingClear {
    workStatuses: WorkStatus[];
    artistStatuses: ArtistStatus[];
    platforms: Platform[] | null;
    // " from Pixiv and X", or empty for every platform.
    from: string;
    works: number;
    artists: number;
    secondsLeft: number;
}

const NO_COUNTS: Stats = {
    works: { Queued: 0, Liked: 0, Disliked: 0 },
    artists: { Queued: 0, Watching: 0, Seen: 0 },
};

function joinAnd(items: readonly string[]): string {
    return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

function toggled<T>(set: ReadonlySet<T>, value: T): ReadonlySet<T> {
    const next = new Set(set);
    if (!next.delete(value)) next.add(value);
    return next;
}

function importSummary(r: ImportResult): string {
    const part = (c: ImportCounts, word: string) => {
        const bits = [`${plural(c.added, word)} added`];
        if (c.updated) bits.push(`${c.updated} updated`);
        return bits.join(', ');
    };
    return `Imported: ${part(r.works, 'work')}; ${part(r.artists, 'artist')}.`;
}

function plural(n: number, word: string): string {
    return `${n} ${word}${n === 1 ? '' : 's'}`;
}

// Import from a site: the page where the extension opens its import dialog (#art-doomscroll-import), and what it reads.
const IMPORT_SITES: { platform: Platform; url: string; what: string }[] = [
    { platform: 'Pixiv', url: 'https://www.pixiv.net/#art-doomscroll-import', what: 'Bookmarks and followed artists' },
    { platform: 'X', url: 'https://x.com/i/history/likes#art-doomscroll-import', what: 'Likes, bookmarks and follows (minutes for thousands)' },
    { platform: 'Danbooru', url: 'https://danbooru.donmai.us/posts#art-doomscroll-import', what: 'Favorites' },
    { platform: 'ArtStation', url: 'https://www.artstation.com/?sort_by=community&dimension=all#art-doomscroll-import', what: 'Likes and followed artists' },
    { platform: 'DeviantArt', url: 'https://www.deviantart.com/#art-doomscroll-import', what: 'Favourites and watched artists' },
];

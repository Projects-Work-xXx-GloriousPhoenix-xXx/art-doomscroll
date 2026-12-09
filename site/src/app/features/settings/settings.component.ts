import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse, httpResource } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ARTIST_STATUSES, ArtistStatus, Stats, WORK_STATUSES, WorkStatus } from '../../core/api.models';
import { AuthService } from '../../core/auth.service';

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

// Account and data: export the library as JSON and import it back, clear works/artists by status, delete the
// account. Import previews first (a dry run on the server); the destructive actions ask for a confirmation in
// place (clear) or the account's email (delete).
@Component({
    selector: 'app-settings',
    imports: [DatePipe, RouterLink],
    templateUrl: './settings.component.html',
    styleUrl: './settings.component.scss',
})
export default class SettingsComponent {
    private readonly http = inject(HttpClient);
    private readonly auth = inject(AuthService);

    protected readonly user = this.auth.user;
    protected readonly stats = httpResource<Stats>(() => `${environment.apiUrl}/me/stats`);
    protected readonly workStatuses = WORK_STATUSES;
    protected readonly artistStatuses = ARTIST_STATUSES;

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

    // Clear library
    protected readonly clearWorks = signal<ReadonlySet<WorkStatus>>(new Set());
    protected readonly clearArtists = signal<ReadonlySet<ArtistStatus>>(new Set());
    protected readonly confirmingClear = signal(false);
    protected readonly clearing = signal(false);
    protected readonly clearResult = signal<string | null>(null);
    protected readonly clearError = signal<string | null>(null);
    protected readonly clearCounts = computed(() => {
        const stats = this.stats.value();
        const works = [...this.clearWorks()].reduce((sum, s) => sum + (stats?.works[s] ?? 0), 0);
        const artists = [...this.clearArtists()].reduce((sum, s) => sum + (stats?.artists[s] ?? 0), 0);
        return { works, artists };
    });
    protected readonly canClear = computed(() => this.clearCounts().works + this.clearCounts().artists > 0);

    // Delete account
    protected readonly deleteEmail = signal('');
    protected readonly deleting = signal(false);
    protected readonly deleteError = signal<string | null>(null);
    protected readonly emailMatches = computed(() =>
        this.deleteEmail().trim().toLowerCase() === this.user()?.email.toLowerCase());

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

    // A file was picked: parse it and ask the server what importing it would do.
    protected async pickImport(input: HTMLInputElement): Promise<void> {
        const file = input.files?.[0];
        input.value = ''; // picking the same file again fires change again
        if (!file) return;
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
                ? `${file.name} is not an art-doomscroll export.`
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

    protected async clear(): Promise<void> {
        this.clearing.set(true);
        this.clearError.set(null);
        try {
            const result = await firstValueFrom(this.http.post<ClearResult>(`${environment.apiUrl}/me/library/clear`, {
                workStatuses: [...this.clearWorks()],
                artistStatuses: [...this.clearArtists()],
            }));
            this.clearResult.set(`Removed ${plural(result.worksDeleted, 'work')} and ${plural(result.artistsDeleted, 'artist')}.`);
            this.clearWorks.set(new Set());
            this.clearArtists.set(new Set());
            this.stats.reload();
        } catch {
            this.clearError.set("Couldn't clear. Try again.");
        } finally {
            this.clearing.set(false);
            this.confirmingClear.set(false);
        }
    }

    protected async deleteAccount(): Promise<void> {
        if (!this.emailMatches()) return;
        this.deleting.set(true);
        this.deleteError.set(null);
        try {
            await firstValueFrom(this.http.delete(`${environment.apiUrl}/me`, { body: { email: this.deleteEmail().trim() } }));
            await this.auth.accountDeleted();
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

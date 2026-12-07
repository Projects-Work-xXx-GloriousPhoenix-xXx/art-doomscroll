import { Pipe, PipeTransform } from '@angular/core';
import { environment } from '../../environments/environment';

@Pipe({ name: 'proxiedImage' })
export class ProxiedImagePipe implements PipeTransform {
    transform(url: string | null | undefined): string | null {
        return url ? `${environment.apiUrl}/images?url=${encodeURIComponent(url)}` : null;
    }
}
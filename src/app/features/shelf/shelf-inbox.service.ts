import { Injectable, signal } from '@angular/core';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';

/** The zip of a whole shelf waiting for the panel to put what it holds on this one. */
@Injectable({ providedIn: 'root' })
export class ShelfInboxService {
  readonly dropped = signal<readonly ZipEntry[] | null>(null);
}

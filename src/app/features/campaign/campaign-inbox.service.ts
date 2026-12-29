import { Injectable, signal } from '@angular/core';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';

/** The zip of a campaign's book waiting for the panel to put it among this browser's. */
@Injectable({ providedIn: 'root' })
export class CampaignInboxService {
  readonly dropped = signal<readonly ZipEntry[] | null>(null);
}

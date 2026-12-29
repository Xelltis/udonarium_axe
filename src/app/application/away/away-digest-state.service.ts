import { Injectable, signal } from '@angular/core';
import type { AwayDigest } from '@axe/domain/away/away-digest';

/** What went on while the reader was away, from when it is told until they put it away; null for nothing to tell. */
@Injectable({ providedIn: 'root' })
export class AwayDigestStateService {
  private readonly told = signal<AwayDigest | null>(null);
  readonly digest = this.told.asReadonly();

  tell(digest: AwayDigest | null): void {
    this.told.set(digest);
  }
}

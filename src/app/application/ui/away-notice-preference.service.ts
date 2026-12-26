import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { type AwayNoticeKind, type AwayNoticeSetting, parseAwayNotice } from '@axe/domain/ui/away-notice';

/**
 * What this reader is told of while they look elsewhere: the count in the title, the browser's
 * notices, and what those are for. Kept in this browser and never sent to the room.
 */
@Injectable({ providedIn: 'root' })
export class AwayNoticePreferenceService {
  private readonly held = signal<AwayNoticeSetting>(parseAwayNotice(readLocal(STORAGE_KEYS.awayNotice)));

  /** The choices as they stand. */
  readonly setting = this.held.asReadonly();

  setTitle(title: boolean): void {
    this.write({ ...this.held(), title });
  }

  setBrowser(browser: boolean): void {
    this.write({ ...this.held(), browser });
  }

  setKind(kind: AwayNoticeKind, on: boolean): void {
    const setting = this.held();
    this.write({ ...setting, kinds: { ...setting.kinds, [kind]: on } });
  }

  private write(setting: AwayNoticeSetting): void {
    this.held.set(setting);
    writeLocal(STORAGE_KEYS.awayNotice, JSON.stringify(setting));
  }
}

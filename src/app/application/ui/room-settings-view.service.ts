import { Injectable, signal } from '@angular/core';
import type { RoomSettingsTab } from '@axe/domain/ui/room-settings-tab';

/**
 * Which part the room settings panel shows, kept apart from the panel so that whatever opens it can
 * have it open on a part, the panel open already or not, as the turn order bar opens it on the round.
 * The panel goes back to its first part as it is closed, so one opened anew by its name opens there.
 */
@Injectable({ providedIn: 'root' })
export class RoomSettingsViewService {
  /** The part shown. */
  readonly tab = signal<RoomSettingsTab>('general');

  /** Has the panel show a part, now where it stands open and as it opens otherwise. */
  show(tab: RoomSettingsTab): void {
    this.tab.set(tab);
  }

  /** Has the panel open on its first part next time, as it does once it is closed. */
  forget(): void {
    this.tab.set('general');
  }
}

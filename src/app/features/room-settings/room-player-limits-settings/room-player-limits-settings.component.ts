import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import type { RoomSettingKey } from '@axe/application/tabletop/room-settings';
import { PlayLimitsNotesComponent } from '@axe/features/room-settings/play-limits-notes/play-limits-notes.component';
import { RoomSettingsAccessService, type SettingField } from '@axe/features/room-settings/room-settings-access.service';
import { TranslocoModule } from '@jsverse/transloco';

/** One of the limits the room may put on its players, as the part shows it. */
interface PlayerLimit {
  readonly key: Extract<RoomSettingKey, 'plOwnPiecesOnly' | 'boardByMaster' | 'plMakesNothing'>;
  readonly field: SettingField<boolean>;
}

/**
 * The part of the room settings that keeps the players from what the game master keeps for themselves:
 * other seats' pieces, the board, and making things on the table, each a limit of its own, off until
 * the game master turns it on. Only the game master changes them, and only where what holds the room
 * keeps them: always among peers, and on a room server once it lets the seat in at a version that does.
 * Everyone else reads them as they stand.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'room-player-limits-settings',
  templateUrl: './room-player-limits-settings.component.html',
  host: { class: 'contents' },
  imports: [PlayLimitsNotesComponent, TranslocoModule],
})
export class RoomPlayerLimitsSettingsComponent {
  private readonly access = inject(RoomSettingsAccessService);
  private readonly serverFeatures = inject(ServerFeaturesService);

  /** The limits, in the order the part lists them. */
  protected readonly limits: readonly PlayerLimit[] = (
    ['plOwnPiecesOnly', 'boardByMaster', 'plMakesNothing'] as const
  ).map((key) => ({ key, field: this.access.setting(key) }));

  /** Whether this reader may turn the limits on and off: the game master, where what holds the room keeps them. */
  protected readonly canChange = computed(
    () => this.access.mayChange('plOwnPiecesOnly') && this.serverFeatures.supports('playLimits')
  );

  /** Turns a limit on or off, where this reader may. */
  protected set(limit: PlayerLimit, on: boolean): void {
    if (this.canChange()) limit.field.value = on;
  }
}

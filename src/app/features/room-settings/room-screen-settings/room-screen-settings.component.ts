import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Where the room settings send a reader who looks here for how their own screen shows the table, which is
 * set in the window of this seat's view and reaches nobody else.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'room-screen-settings',
  templateUrl: './room-screen-settings.component.html',
  host: { class: 'contents' },
  imports: [TranslocoModule],
})
export class RoomScreenSettingsComponent {
  private readonly roomPanels = inject(RoomPanelService);

  /** Opens the window this seat chooses how it looks at the table in. */
  openSeatView(): void {
    this.roomPanels.show('tabletopDisplay');
  }
}

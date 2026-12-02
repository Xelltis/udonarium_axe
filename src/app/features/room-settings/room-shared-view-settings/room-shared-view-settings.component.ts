import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { StatusAilmentService } from '@axe/application/character/status-ailment.service';
import { triggerUpdateGameObject } from '@axe/core/event/domain-events';
import { TABLE_FACING_MARKS } from '@axe/domain/tabletop/table-facing-mark';
import { RoomSettingsAccessService } from '@axe/features/room-settings/room-settings-access.service';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * What the room shows everyone: how a piece shows which way it faces, which resources every piece
 * shows as bars over its head, whether its picture keeps to its cell seen from above or faces the
 * reader in 3D, whether it shows the looks of the states it wears, and whether number resources
 * carry sliders. Only the master changes any of it.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'room-shared-view-settings',
  templateUrl: './room-shared-view-settings.component.html',
  host: { class: 'contents' },
  imports: [FormsModule, TranslocoModule],
})
export class RoomSharedViewSettingsComponent {
  private readonly access = inject(RoomSettingsAccessService);
  private readonly ailments = inject(StatusAilmentService);

  readonly isSharedReadOnly = this.access.isSharedReadOnly;

  readonly facingMarks = TABLE_FACING_MARKS;

  /** How a piece shows which way it faces, as the rules in force have it; setting it writes the room's own answer. */
  readonly facingMark = this.access.setting('facingMark');

  /**
   * Whether a tall piece picture is held inside its cell while the table is seen from above, as the
   * rules in force have it; setting it writes the room's own answer.
   */
  readonly pieceImageInCell = this.access.setting('pieceImageInCell');

  /** Whether a piece keeps its face to the reader, which is the table's own decision. */
  readonly imageBillboard = this.access.field(
    () => this.access.viewTable()?.imageBillboard ?? false,
    (value) => {
      const table = this.access.viewTable();
      if (!this.access.mayWrite('shared') || !table) return;
      table.imageBillboard = value;
      triggerUpdateGameObject(table.toContext());
    }
  );

  /** Whether a number resource that says nothing of its own slider shows one, for the whole room. */
  readonly resourceSliderByDefault = this.access.setting('resourceSliderByDefault');

  /** The names of the resources every piece shows as a bar over its head, as the room writes them. */
  readonly pieceGaugeNames = this.access.setting('pieceGaugeNames');

  /**
   * Whether the picture of a piece wearing a state shows the look the room's list of states gives it,
   * which the list keeps rather than the room's config; only the master may ask for it.
   */
  readonly ailmentLooksOnPictures = this.access.field(
    () => this.ailments.showsLooksOnPictures(),
    (value) => this.ailments.setShowsLooksOnPictures(value)
  );
}

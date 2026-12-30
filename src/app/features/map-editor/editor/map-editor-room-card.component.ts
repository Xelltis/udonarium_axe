import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ROOM_STYLES } from '@axe/domain/map-editor/room-styles';
import { HIGHEST_WALL, LOWEST_WALL, MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { TranslocoModule } from '@jsverse/transloco';

/** What the room picked is built like and fitted out as, each to be changed on the spot. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-room-card',
  templateUrl: './map-editor-room-card.component.html',
  host: { class: 'flex flex-col gap-2' },
  imports: [FormsModule, TranslocoModule],
})
export class MapEditorRoomCardComponent {
  protected readonly rooms = inject(MapEditorRooms);
  private readonly t = inject(TRANSLATE_FN);

  readonly fitAsked = output<void>();

  protected readonly styles = ROOM_STYLES;
  protected readonly lowest = LOWEST_WALL;
  protected readonly highest = HIGHEST_WALL;
  /** How a kind picked by lot is offered: with the one it fell on the last time, once it has. */
  protected readonly byLot = computed(() => {
    const kind = this.rooms.kindByLot();
    if (!kind || this.rooms.kindId()) return this.t('feature.mapEditor.room.anyKind');
    return this.t('feature.mapEditor.room.anyKindNow', { kind: this.t(kind.labelKey) });
  });

  protected takeKind(id: string): void {
    this.rooms.kindId.set(id);
    this.fitAsked.emit();
  }
}

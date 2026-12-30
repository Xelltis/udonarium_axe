import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ROOM_STYLES } from '@axe/domain/map-editor/room-styles';
import { type DungeonKitId, dungeonKitPictureUrl } from '@axe/domain/tabletop/dungeon/dungeon-models';
import { placeableModelIconUrl } from '@axe/domain/tabletop/placeable-models';
import { HIGHEST_WALL, LOWEST_WALL, MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';
import { TranslocoModule } from '@jsverse/transloco';

/** What rooms and walls are built like from now on: the style, by its picture, how tall, and whether with a floor. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-room-tool',
  templateUrl: './map-editor-room-tool.component.html',
  host: { class: 'flex min-h-0 grow flex-col gap-2' },
  imports: [FormsModule, TranslocoModule],
})
export class MapEditorRoomToolComponent {
  protected readonly rooms = inject(MapEditorRooms);
  protected readonly state = inject(MapEditorState);

  protected readonly lowest = LOWEST_WALL;
  protected readonly highest = HIGHEST_WALL;
  protected readonly styles = ROOM_STYLES.map(({ id, labelKey, wall }) => ({
    id,
    labelKey,
    picture: placeableModelIconUrl(wall) ?? dungeonKitPictureUrl(wall as DungeonKitId),
  }));
}

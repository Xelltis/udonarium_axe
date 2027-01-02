import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ROOM_STYLES, ruinedStyleOf, wallsPictureUrl } from '@axe/domain/map-editor/room-styles';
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
  /** Whether the style taken is known as it is once left to itself too. */
  protected readonly mayRuin = computed(() => this.state.tool() === 'room' && !!ruinedStyleOf(this.rooms.livedStyle()));
  protected readonly styles = ROOM_STYLES.filter(({ ruinOf }) => !ruinOf).map((style) => ({
    id: style.id,
    labelKey: style.labelKey,
    picture: wallsPictureUrl(style),
  }));
}

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { wallsPictureUrl } from '@axe/domain/map-editor/room-styles';
import { WALL_DOOR_KINDS } from '@axe/domain/tabletop/dungeon/furnishing-models';
import { cellCenterOf } from '@axe/domain/tabletop/fog/cell-grid';
import { placeableModelIconUrl } from '@axe/domain/tabletop/placeable-models';
import {
  type BarChoice,
  type BarDeed,
  MapEditorFloatBarComponent,
} from '@axe/features/map-editor/editor/map-editor-float-bar.component';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';

/** How far over what is picked the bar floats, and the room it takes over it, in pixels. */
const OVER_PX = 14;
const BAR_PX = 40;
/** How much more of it the row of doors to choose between takes. */
const CHOICES_PX = 42;

/**
 * What can be done to the room or the cell of wall picked, right over it on the map: a room is fitted out, bared or
 * taken away, and a wall made a window, a door or another way through.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'map-editor-room-bar',
  templateUrl: './map-editor-room-bar.component.html',
  host: { class: 'contents' },
  imports: [MapEditorFloatBarComponent],
})
export class MapEditorRoomBarComponent {
  protected readonly rooms = inject(MapEditorRooms);
  private readonly state = inject(MapEditorState);
  private readonly t = inject(TRANSLATE_FN);

  /** Where a point over the map shows, for a map not drawn from straight above: given in cells, its height last. */
  readonly placeOf = input<((x: number, y: number, z: number) => { x: number; y: number }) | null>(null);
  /** How high the ground of the map stands at a point, all in cells. */
  readonly heightAt = input<(x: number, y: number) => number>(() => 0);
  /** How wide what the bar stands over is, in pixels, for it to be kept within; as wide as may be where not told. */
  readonly width = input<number | null>(null);
  /** Whether the settings of the room are laid open. */
  readonly detailed = input(false);
  readonly detailsAsked = output<void>();
  readonly fitAsked = output<void>();
  /** Asks for the wall picked to be taken in hand as a thing, for all of its details. */
  readonly thingAsked = output<void>();

  protected readonly name = computed(() => {
    const box = this.rooms.roomBox();
    if (box) return this.t('feature.mapEditor.room.named', { cols: box.width, rows: box.height });
    return '';
  });

  protected readonly deeds = computed<readonly BarDeed[]>(() => {
    const { rooms } = this;
    const key = (id: string) => `feature.mapEditor.room.${id}`;
    const wall = rooms.wall();
    if (wall) {
      return [
        ...wall.openings.map((opening) => ({
          id: opening,
          labelKey: key(`opening_${opening}`),
          named: true,
          on: opening === wall.opening,
          run: () => rooms.open(opening),
        })),
        {
          id: 'round',
          icon: 'flip',
          labelKey: key('turnRound'),
          apart: true,
          disabled: wall.opening !== 'door',
          run: () => rooms.turnDoorRound(),
        },
        { id: 'thing', icon: 'tune', labelKey: key('thing'), apart: true, run: () => this.thingAsked.emit() },
      ];
    }
    return [
      {
        id: 'fit',
        icon: 'casino',
        labelKey: key(rooms.isFitted() ? 'refit' : 'fit'),
        named: true,
        run: () => this.fitAsked.emit(),
      },
      {
        id: 'bare',
        icon: 'cleaning_services',
        labelKey: key('bare'),
        disabled: !rooms.isFitted(),
        run: () => rooms.bare(),
      },
      {
        id: 'details',
        icon: 'tune',
        labelKey: key('details'),
        on: this.detailed(),
        run: () => this.detailsAsked.emit(),
      },
      {
        id: 'remove',
        icon: 'delete',
        labelKey: key('remove'),
        apart: true,
        takesAway: true,
        run: () => rooms.remove(),
      },
    ];
  });

  /** The doors that may hang where one is picked: the one its walls have, and one of each kind. */
  protected readonly doors = computed<readonly BarChoice[]>(() => {
    const { rooms } = this;
    const hung = rooms.doorKind();
    if (hung === undefined) return [];
    const style = rooms.wallStyle();
    return [null, ...WALL_DOOR_KINDS].map((kind) => ({
      id: kind ?? 'door_own',
      picture: kind ? placeableModelIconUrl(kind) : style && wallsPictureUrl(style),
      icon: 'auto_awesome',
      labelKey: kind ? `feature.tabletop.dungeonGenerator.doorKind.${kind}` : 'feature.mapEditor.room.doorOfWalls',
      on: hung === kind,
      run: () => rooms.hang(kind),
    }));
  });

  /** Where the bar would stand over the map: over the top of what is picked, or under it where there is no room over it. */
  protected readonly over = computed(() => {
    const { rooms } = this;
    const [room, wall] = [rooms.room(), rooms.wall()];
    const cells = room ? [...room.border] : wall ? [wall.cell] : [];
    if (cells.length < 1) return null;
    const tall = BAR_PX + (this.doors().length > 0 ? CHOICES_PX : 0);
    const grid = rooms.grid();
    const middles = cells.map((cell) => {
      const { x, y } = cellCenterOf(grid, cell);
      return { x: x / grid.sizePx, y: y / grid.sizePx };
    });
    const between = (all: readonly number[]) => (Math.min(...all) + Math.max(...all)) / 2;
    const seenAt = this.placeOf();
    if (seenAt) {
      const [height, heightAt] = [rooms.pickedHeight(), this.heightAt()];
      const tops = middles.map(({ x, y }) => seenAt(x, y, heightAt(x, y) + height));
      const y = Math.min(...tops.map((top) => top.y)) - OVER_PX - tall;
      return { x: between(tops.map(({ x }) => x)), y: Math.max(4, y), isUnder: false };
    }
    const [across, down] = [between(middles.map(({ x }) => x)), middles.map(({ y }) => y)];
    const top = this.state.shownAt(across, Math.min(...down) - 0.5);
    const bottom = this.state.shownAt(across, Math.max(...down) + 0.5);
    const y = top.y - OVER_PX - tall;
    const isUnder = y < -BAR_PX / 2;
    return { x: top.x, y: isUnder ? bottom.y + OVER_PX : y, isUnder };
  });
}

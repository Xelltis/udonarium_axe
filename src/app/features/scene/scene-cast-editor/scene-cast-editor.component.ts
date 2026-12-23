import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ImageService } from '@axe/application/storage/image.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { BoardSceneService } from '@axe/application/tabletop/board-scene.service';
import { capturePointer } from '@axe/core/input/pointer-capture';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { findByReference } from '@axe/domain/hotbar/hotbar-reference';
import { BoardScene } from '@axe/domain/scene/board-scene';
import { scenePictureIn } from '@axe/domain/scene/board-scene-parts';
import {
  markForScenes,
  piecesByKey,
  type SceneCastMember,
  sceneCastOf,
  type SceneCastPlace,
  writeSceneCast,
} from '@axe/domain/scene/scene-cast';
import { type MapPoint, middleOnMap, placeOnMap } from '@axe/domain/scene/scene-cast-map';
import { isStage } from '@axe/domain/tabletop/cast-place/cast-place';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { TranslocoModule } from '@jsverse/transloco';

/** The smallest a face is drawn on the map, in px, however large the table. */
const SMALLEST_FACE_PX = 24;
/** How far the pointer goes before a press of a face is a carry, in px. */
const CARRY_PX = 3;
/** How many characters there are before a way to look for one by name is offered. */
const SEARCHED_FROM = 12;

/** A character of the scene as the map shows it. */
interface CastFace {
  readonly key: string;
  readonly piece: GameCharacter;
  readonly name: string;
  readonly url: string;
  readonly place: SceneCastPlace | null;
}

/** Where a face is drawn on the screen: its middle, and how far it reaches from there, in px. */
interface DrawnFace {
  readonly key: string;
  readonly x: number;
  readonly y: number;
  readonly reach: number;
}

/** The face being carried, and where its middle is on the map, in px of the table; null off the map. */
interface HeldFace {
  readonly key: string;
  readonly at: MapPoint | null;
  readonly free: boolean;
}

/**
 * Who is in a scene and where each of them stands, set on a map of its table: a face is carried about the
 * map without the piece on the table moving, so the next scene is made ready unseen. Below it is everybody
 * in the room, pressed to be in the scene or out of it.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'scene-cast-editor',
  templateUrl: './scene-cast-editor.component.html',
  imports: [SafePipe, TranslocoModule],
})
export class SceneCastEditorComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly images = inject(ImageService);
  private readonly names = inject(PieceNameService);
  private readonly scenes = inject(BoardSceneService);

  readonly scene = input.required<BoardScene>();
  readonly canEdit = input(false);

  private readonly map = viewChild<ElementRef<HTMLElement>>('map');
  protected readonly held = signal<HeldFace | null>(null);
  protected readonly wanted = signal('');
  /** Where the pointer took hold of a face, and how far from its middle, until it is let go of. */
  private grip: { readonly x: number; readonly y: number; readonly off: MapPoint; carried: boolean } | null = null;

  protected readonly smallestFacePx = SMALLEST_FACE_PX;

  /** Every piece in the room, each read again whenever it changes. */
  private readonly pieces = computed(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const pieces = this.objectStore.getObjects<GameCharacter>(GameCharacter);
    for (const piece of pieces) this.objectChange.versionOf(piece.identifier)();
    return pieces;
  });

  private readonly members = computed<readonly SceneCastMember[]>(() => {
    const scene = this.scene();
    this.objectChange.versionOf(scene.identifier)();
    return sceneCastOf(scene.castMembers) ?? [];
  });

  /** The table the scene is put on: its own, or the one in view where it names none. */
  private readonly table = computed<GameTable | null>(
    () => {
      const scene = this.scene();
      this.objectChange.versionOf(scene.identifier)();
      this.objectChange.versionOf('TableSelecter')();
      this.objectChange.collectionOf(GameTable.aliasName)();
      const tables = this.objectStore.getObjects<GameTable>(GameTable);
      const named = findByReference(tables, scene.tableIdentifier, scene.tableName)?.thing;
      const table = named ?? TableSelecter.instance.viewTable;
      if (table) this.objectChange.versionOf(table.identifier)();
      return table;
    },
    { equal: () => false }
  );

  /** The ground the map is drawn of: how large it is, its floor in this scene, and its stages. */
  protected readonly ground = computed(() => {
    const table = this.table();
    if (!table || !(table.gridSize > 0)) return null;
    const { width, height, gridSize } = table;
    const picture = scenePictureIn(this.scene().floorImageIdentifier);
    const floor = picture === undefined ? table.imageIdentifier : picture;
    this.objectChange.collectionOf(WhiteBoard.aliasName)();
    const stages = table.boardsShown.filter(isStage).map((stage) => {
      this.objectChange.versionOf(stage.identifier)();
      return {
        identifier: stage.identifier,
        left: (stage.location.x / (width * gridSize)) * 100,
        top: (stage.location.y / (height * gridSize)) * 100,
        width: (stage.width / width) * 100,
        height: (stage.height / height) * 100,
        rotate: stage.rotate,
      };
    });
    return { width, height, url: floor ? this.images.urlOf(floor) : '', stages };
  });

  /** The characters of the scene, those no longer in the room left out. */
  private readonly faces = computed<readonly CastFace[]>(() => {
    const named = piecesByKey(this.pieces());
    return this.members().flatMap(({ key, place }) => {
      const piece = named.get(key);
      return piece ? [{ key, piece, name: this.names.shown(piece), url: this.urlOf(piece), place }] : [];
    });
  });

  /** The faces on the map, the one being carried where the pointer has it. */
  protected readonly onMap = computed(() => {
    const table = this.table();
    if (!table) return [];
    const held = this.held();
    const [widthPx, heightPx] = [table.width * table.gridSize, table.height * table.gridSize];
    return this.faces().flatMap((face) => {
      const isHeld = held?.key === face.key;
      const place = isHeld && held.at ? placeOnMap(table, face.piece, held.at, face.place, held.free) : face.place;
      if (!place) return [];
      const middle = middleOnMap(table, place, face.piece);
      return [
        {
          key: face.key,
          name: face.name,
          url: face.url,
          isHeld,
          left: (middle.x / widthPx) * 100,
          top: (middle.y / heightPx) * 100,
          size: (Math.max(1, Number(face.piece.size) || 1) / table.width) * 100,
        },
      ];
    });
  });

  /**
   * Those in the scene whose place is still to be set, who come in wherever there is room. One being carried
   * onto the map stays among them, unseen, as what the pointer holds on to.
   */
  protected readonly placeless = computed(() => {
    const held = this.held();
    return this.faces()
      .filter((face) => face.place === null)
      .map((face) => ({ ...face, isOnMap: held?.key === face.key && held.at !== null }));
  });

  /** Everybody in the room who may be in a scene, the players' characters first, and whether each is in this one. */
  protected readonly everybody = computed(() => {
    const inScene = new Set(this.faces().map((face) => face.piece));
    return this.pieces()
      .filter((piece) => !piece.isWrittenAsPart)
      .map((piece) => ({
        piece,
        identifier: piece.identifier,
        name: this.names.shown(piece),
        url: this.urlOf(piece),
        inScene: inScene.has(piece),
        isGone: piece.location.name === 'graveyard',
      }))
      .sort(
        (a, b) =>
          Number(a.piece.isNpc) - Number(b.piece.isNpc) || a.name.localeCompare(b.name, undefined, { numeric: true })
      );
  });

  protected readonly isSearched = computed(() => this.everybody().length >= SEARCHED_FROM);

  protected readonly people = computed(() => {
    const wanted = this.isSearched() ? this.wanted().trim().toLowerCase() : '';
    const everybody = this.everybody();
    return wanted.length < 1 ? everybody : everybody.filter(({ name }) => name.toLowerCase().includes(wanted));
  });

  protected readonly keeps = computed(() => {
    const scene = this.scene();
    this.objectChange.versionOf(scene.identifier)();
    return `${scene.castKeeps ?? ''}` === 'true';
  });

  /** Has the scene hold who is in it and where they stand just now. */
  protected takeNow(): void {
    if (this.canEdit()) this.scenes.takeCast(this.scene());
  }

  protected setKeeps(keeps: boolean): void {
    if (this.canEdit()) this.scene().castKeeps = keeps ? 'true' : '';
  }

  /** Puts a character in the scene, where they stand if they are on its table, or takes them out of it. */
  protected toggle(piece: GameCharacter): void {
    if (!this.canEdit()) return;
    const face = this.faces().find((one) => one.piece === piece);
    if (face) return this.write(this.members().filter(({ key }) => key !== face.key));
    const [key] = markForScenes([piece], this.pieces());
    const rest = this.members().filter((member) => member.key !== key);
    this.write([...rest, { key, place: this.scenes.placeInScene(piece, this.table()) }]);
  }

  /** Takes hold of a face with the pointer, on the map or among those with no place yet. */
  protected grab(event: PointerEvent, face: { readonly key: string }): void {
    const ground = this.map()?.nativeElement;
    if (!this.canEdit() || event.button !== 0 || !ground) return;
    const target = event.currentTarget as HTMLElement;
    capturePointer(target, event.pointerId);
    const box = target.getBoundingClientRect();
    const pressed = { key: face.key, x: box.left + box.width / 2, y: box.top + box.height / 2, reach: box.width / 2 };
    const taken = ground.contains(target) ? this.faceUnder(event, pressed, ground) : pressed;
    const off = { x: taken.x - event.clientX, y: taken.y - event.clientY };
    this.grip = { x: event.clientX, y: event.clientY, off, carried: false };
    this.held.set({ key: taken.key, at: null, free: false });
  }

  /**
   * The face of the map a press takes hold of: the one pressed, or, where the press landed only in the room
   * a finger is given round it, the one whose edge is nearest, as that room may lie over another face.
   */
  private faceUnder(event: PointerEvent, pressed: DrawnFace, ground: HTMLElement): DrawnFace {
    const apart = ({ x, y, reach }: DrawnFace) => Math.hypot(x - event.clientX, y - event.clientY) - reach;
    if (apart(pressed) <= 0) return pressed;
    const box = ground.getBoundingClientRect();
    const drawn = this.onMap().map(({ key, left, top, size }) => ({
      key,
      x: box.left + (left / 100) * box.width,
      y: box.top + (top / 100) * box.height,
      reach: Math.max(SMALLEST_FACE_PX, (size / 100) * box.width) / 2,
    }));
    return drawn.reduce((nearest, face) => (apart(face) < apart(nearest) ? face : nearest), pressed);
  }

  protected carry(event: PointerEvent): void {
    const { grip } = this;
    const held = this.held();
    if (!grip || !held) return;
    grip.carried ||= Math.hypot(event.clientX - grip.x, event.clientY - grip.y) > CARRY_PX;
    if (!grip.carried) return;
    const point = { x: event.clientX + grip.off.x, y: event.clientY + grip.off.y };
    this.held.set({ ...held, at: this.pointOf(point, held.key), free: event.altKey });
  }

  protected drop(): void {
    const held = this.held();
    this.letGo();
    if (held?.at) this.moveTo(held.key, held.at, held.free);
  }

  /** Leaves a face where it was, as a carry the browser broke off does. */
  protected letGo(): void {
    this.grip = null;
    this.held.set(null);
  }

  /** Moves a face a cell along with the arrow keys, one with no place yet from the middle of the map. */
  protected nudge(event: KeyboardEvent, key: string): void {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    const table = this.table();
    const face = this.faces().find((one) => one.key === key);
    if (!step || !table || !face || !this.canEdit()) return;
    event.preventDefault();
    const middle = face.place
      ? middleOnMap(table, face.place, face.piece)
      : { x: (table.width * table.gridSize) / 2, y: (table.height * table.gridSize) / 2 };
    this.moveTo(key, { x: middle.x + step[0] * table.gridSize, y: middle.y + step[1] * table.gridSize }, false);
  }

  private moveTo(key: string, middle: MapPoint, free: boolean): void {
    const table = this.table();
    const face = this.faces().find((one) => one.key === key);
    if (!table || !face || !this.canEdit()) return;
    const place = placeOnMap(table, face.piece, middle, face.place, free);
    this.write(this.members().map((member) => (member.key === key ? { key, place } : member)));
  }

  /**
   * The point of the table a point of the screen is over on the map. One off the map is the nearest on it
   * for a face that has a place, and nothing for one that has none, which stays so.
   */
  private pointOf(at: MapPoint, key: string): MapPoint | null {
    const table = this.table();
    const box = this.map()?.nativeElement.getBoundingClientRect();
    if (!table || !box || !(box.width > 0) || !(box.height > 0)) return null;
    const x = (at.x - box.left) / box.width;
    const y = (at.y - box.top) / box.height;
    const isOff = x < 0 || y < 0 || x > 1 || y > 1;
    if (isOff && !this.faces().some((face) => face.key === key && face.place)) return null;
    return { x: x * table.width * table.gridSize, y: y * table.height * table.gridSize };
  }

  private write(members: readonly SceneCastMember[]): void {
    this.scene().castMembers = writeSceneCast(members);
  }

  private urlOf(piece: GameCharacter): string {
    return this.images.urlOf(piece.shownImageIdentifier);
  }
}

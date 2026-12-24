import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { AtHandService, type SnareAtHand } from '@axe/application/adventure/at-hand.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DoorService } from '@axe/application/tabletop/door.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { isOpenable } from '@axe/domain/adventure/run-things';
import { MAP_PICK_LAYERS } from '@axe/domain/tabletop/pick/faint-pick';
import type { Terrain } from '@axe/domain/tabletop/terrain';
import { isOnTable, SLOP_PX, TABLE_LAYER } from '@axe/features/dungeon-run/table-press';
import { type FloorMarkLayer, floorMarkLayersOf, layFloorMarks } from '@axe/ui/tabletop/floor-marks';

/** How far about something in reach its frame on the floor runs, and how far over the ground it lies, in table pixels. */
const FRAME_ROOM_PX = 5;
const FRAME_LIFT_PX = 4;
const FRAME_COLOUR = 'rgb(255, 208, 92)';

/** What a press on something of a floor comes to. */
interface Pressed {
  /** Whether it has something done, and does not only say why it has not. */
  readonly isInReach: boolean;
  readonly press: () => void;
  /** The door it opens, where it is a shut door in reach. */
  readonly door?: Terrain;
}

/**
 * Presses on the chests and whatever else of a floor may be opened, on its springs, its shrines and its lever, on
 * the traps the party knows of, and on the kegs of powder that foes stand by: one that somebody this seat plays is
 * near enough to is opened, seen to or lit by them, and one farther off says that they have to come nearer. A keg
 * that would catch one of the party too is lit in the band alone, which says whom, and a door the lever holds shut
 * says that a lever does. A shut door somebody this seat plays stands by is opened by this seat's hand, as a press
 * on any door is, or found locked. Those in reach are framed on the floor, but for a door, which is framed where
 * it is drawn as the pointer is over it (see `pointedDoor`), and the pointer is a hand over them all.
 */
@Injectable()
export class ThingPressService {
  private readonly atHand = inject(AtHandService);
  private readonly doors = inject(DoorService);
  private readonly pick = inject(TablePickService);
  private readonly snackbar = inject(SnackbarService);
  private readonly tabletop = inject(TabletopService);
  private readonly t = inject(TRANSLATE_FN);

  private down: { readonly x: number; readonly y: number; readonly on: EventTarget | null } | null = null;
  private frame: number | null = null;
  private passed: PointerEvent | null = null;
  /** The layer of the page the pointer is shown as a hand over, while it is. */
  private shown: HTMLElement | null = null;
  private readonly pointedAt = signal<Terrain | null>(null);
  /** The shut door in reach the mouse is over, which a press opens, or null while it is over none. */
  readonly pointedDoor = this.pointedAt.asReadonly();

  private readonly frames = computed<readonly FloorMarkLayer[]>(() => {
    const cellPx = this.tabletop.gridSize();
    const things = this.atHand.inReach().map(({ thing, block }) => frameOf(thing, block.posZ, cellPx));
    const snares = this.snaresInReach().map(({ on }) => frameOf(on, 0, cellPx));
    const kegs = this.atHand.kegs().map(({ on, block }) => frameOf(on, block?.posZ ?? 0, cellPx));
    return floorMarkLayersOf([...things, ...snares, ...kegs]);
  });

  private readonly snaresInReach = computed(() => this.atHand.snares().filter(({ by }) => by !== null));

  constructor() {
    layFloorMarks('things', this.frames);
    const listeners: readonly [string, (event: never) => void][] = [
      ['pointermove', this.onPointerMove],
      ['pointerdown', this.onPointerDown],
      ['pointerup', this.onPointerUp],
      ['click', this.onClick],
    ];
    for (const [type, listener] of listeners) document.addEventListener(type, listener as EventListener, true);
    inject(DestroyRef).onDestroy(() => {
      for (const [type, listener] of listeners) document.removeEventListener(type, listener as EventListener, true);
      if (this.frame !== null) cancelAnimationFrame(this.frame);
      this.showHand(null);
      this.pointedAt.set(null);
    });
  }

  /** Follows the pointer over the table, once a frame however often it tells of itself. */
  private readonly onPointerMove = (event: PointerEvent): void => {
    const isAnyInReach = this.frames().length > 0 || this.atHand.doors().length > 0;
    if (event.pointerType === 'touch' || (this.shown === null && !isAnyInReach)) return;
    this.passed = event;
    this.frame ??= requestAnimationFrame(() => {
      this.frame = null;
      const { passed } = this;
      if (!passed) return;
      if (passed.buttons !== 0) {
        this.pointedAt.set(null);
        return;
      }
      const one = this.thingAt(passed.target, passed.clientX, passed.clientY);
      this.pointedAt.set(one?.door ?? null);
      this.showHand(one?.isInReach ? document.querySelector<HTMLElement>(TABLE_LAYER) : null);
    });
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.down = { x: event.clientX, y: event.clientY, on: event.target };
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const { down } = this;
    if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > SLOP_PX) this.down = null;
  };

  private readonly onClick = (event: MouseEvent): void => {
    const { down } = this;
    this.down = null;
    if (!down || event.detail < 1) return;
    const one = this.thingAt(down.on, down.x, down.y);
    if (!one) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    one.press();
  };

  /** What a press at a point of the page comes to, or null where something else takes it. */
  private thingAt(on: EventTarget | null, clientX: number, clientY: number): Pressed | null {
    const [things, snares, kegs, doors] = [
      this.atHand.things(),
      this.atHand.snares(),
      this.atHand.kegs(),
      this.atHand.doors(),
    ];
    const count = things.length + snares.length + kegs.length + doors.length;
    if (count < 1 || !isOnTable(this.pick, on, clientX, clientY)) return null;
    const target = this.pick.pressedAt(clientX, clientY)?.target;
    const thing = things.find(({ block }) => block.identifier === target?.id);
    if (thing) {
      const otherwise = isOpenable(thing.thing) ? 'open.tooFar' : `open.far.${thing.thing.kind}`;
      return this.pressed(thing.by !== null, () => this.atHand.openThing(thing), otherwise);
    }
    const lock = this.atHand.locks().find((one) => one.doors.some(({ identifier }) => identifier === target?.id));
    if (lock) return this.pressed(true, () => this.atHand.pickLock(lock), '');
    const door = this.atHand.barred().find(({ identifier }) => identifier === target?.id);
    if (door && this.doors.refusalOf(door) === 'locked') return this.pressed(false, () => {}, 'open.barred');
    const shut = doors.find(({ identifier }) => identifier === target?.id);
    if (shut) return { isInReach: true, press: () => this.openDoor(shut), door: shut };
    const keg = target && kegs.find(({ block }) => block?.identifier === target.id);
    if (keg)
      return this.pressed(keg.friends === '', () => this.atHand.light(keg), 'keg.friendsToo', { names: keg.friends });
    if (target && !MAP_PICK_LAYERS.includes(target.layer)) return null;
    const at = this.pick.landingAt(clientX, clientY);
    const [col, row] = [at.x, at.y].map((px) => Math.floor(px / this.tabletop.gridSize()));
    const isOver = ({ on: { x, y, w, h } }: SnareAtHand): boolean => col >= x && col < x + w && row >= y && row < y + h;
    const snare = snares.find((one) => isOver(one) && one.stop !== 'knock-over');
    return snare ? this.pressed(snare.by !== null, () => this.atHand.seeTo(snare), 'snare.tooFar') : null;
  }

  /**
   * Opens a shut door by this seat's hand, as a press on it does; has the lock of one that is locked picked by whoever
   * could, or says that it is locked.
   */
  openDoor(door: Terrain): void {
    const lock = this.atHand.locks().find(({ doors }) => doors.includes(door));
    if (lock) return this.atHand.pickLock(lock);
    if (this.atHand.openDoor(door) !== 'locked') return;
    this.snackbar.show(this.t('feature.tabletop.contextMenu.doorLocked'));
  }

  /** A press that does something, or else says why it has not. */
  private pressed(isInReach: boolean, does: () => void, otherwise: string, params = {}): Pressed {
    const says = (): void => this.snackbar.show(this.t(`feature.dungeonRun.${otherwise}`, params));
    return { isInReach, press: isInReach ? does : says };
  }

  private showHand(over: HTMLElement | null): void {
    if (this.shown === over) return;
    if (this.shown) this.shown.style.cursor = '';
    if (over) over.style.cursor = 'pointer';
    this.shown = over;
  }
}

/** The frame on the floor about something in reach, which stands at a height. */
function frameOf({ x, y, w, h }: SnareAtHand['on'], heightPx: number, cellPx: number): FloorMarkLayer {
  const [left, top] = [x * cellPx - FRAME_ROOM_PX, y * cellPx - FRAME_ROOM_PX];
  const [right, bottom] = [(x + w) * cellPx + FRAME_ROOM_PX, (y + h) * cellPx + FRAME_ROOM_PX];
  const points = [
    { x: left, y: top },
    { x: right, y: top },
    { x: right, y: bottom },
    { x: left, y: bottom },
  ];
  const fill = { colour: FRAME_COLOUR, opacity: 0.16 };
  const stroke = { colour: FRAME_COLOUR, widthPx: 4, round: true };
  return { heightPx: heightPx + FRAME_LIFT_PX, marks: [{ kind: 'line', points, closed: true, fill, stroke }] };
}

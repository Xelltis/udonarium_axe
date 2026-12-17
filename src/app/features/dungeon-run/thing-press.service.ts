import { computed, DestroyRef, inject, Injectable } from '@angular/core';
import { AtHandService, type ThingAtHand } from '@axe/application/adventure/at-hand.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { isOnTable, SLOP_PX, TABLE_LAYER } from '@axe/features/dungeon-run/table-press';
import { type FloorMarkLayer, floorMarkLayersOf, layFloorMarks } from '@axe/ui/tabletop/floor-marks';

/** How far about something in reach its frame on the floor runs, and how far over the ground it lies, in table pixels. */
const FRAME_ROOM_PX = 5;
const FRAME_LIFT_PX = 4;
const FRAME_COLOUR = 'rgb(255, 208, 92)';

/**
 * Presses on the chests and whatever else of a floor may be opened: one that somebody this seat plays is near
 * enough to is opened by them, and one farther off says that they have to come nearer. Those in reach are
 * framed on the floor, and the pointer is a hand over them.
 */
@Injectable()
export class ThingPressService {
  private readonly atHand = inject(AtHandService);
  private readonly pick = inject(TablePickService);
  private readonly snackbar = inject(SnackbarService);
  private readonly tabletop = inject(TabletopService);
  private readonly t = inject(TRANSLATE_FN);

  private down: { readonly x: number; readonly y: number; readonly on: EventTarget | null } | null = null;
  private frame: number | null = null;
  private passed: PointerEvent | null = null;
  /** The layer of the page the pointer is shown as a hand over, while it is. */
  private shown: HTMLElement | null = null;

  private readonly frames = computed<readonly FloorMarkLayer[]>(() => {
    const cellPx = this.tabletop.gridSize();
    return floorMarkLayersOf(this.atHand.inReach().map((one) => frameOf(one, cellPx)));
  });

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
    });
  }

  /** Follows the pointer over the table, once a frame however often it tells of itself. */
  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' || (this.shown === null && this.atHand.inReach().length < 1)) return;
    this.passed = event;
    this.frame ??= requestAnimationFrame(() => {
      this.frame = null;
      const { passed } = this;
      if (!passed || passed.buttons !== 0) return;
      const thing = this.thingAt(passed.target, passed.clientX, passed.clientY);
      this.showHand(thing?.by ? document.querySelector<HTMLElement>(TABLE_LAYER) : null);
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
    const thing = this.thingAt(down.on, down.x, down.y);
    if (!thing) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!this.atHand.openThing(thing)) this.snackbar.show(this.t('feature.dungeonRun.open.tooFar'));
  };

  /** What there is to open at a point of the page, or null where something else takes a press there. */
  private thingAt(on: EventTarget | null, clientX: number, clientY: number): ThingAtHand | null {
    const things = this.atHand.things();
    if (things.length < 1 || !isOnTable(this.pick, on, clientX, clientY)) return null;
    const id = this.pick.pressedAt(clientX, clientY)?.target.id;
    return things.find(({ block }) => block.identifier === id) ?? null;
  }

  private showHand(over: HTMLElement | null): void {
    if (this.shown === over) return;
    if (this.shown) this.shown.style.cursor = '';
    if (over) over.style.cursor = 'pointer';
    this.shown = over;
  }
}

/** The frame on the floor about something in reach. */
function frameOf({ thing: { x, y, w, h }, block }: ThingAtHand, cellPx: number): FloorMarkLayer {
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
  return { heightPx: block.posZ + FRAME_LIFT_PX, marks: [{ kind: 'line', points, closed: true, fill, stroke }] };
}

import { DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { type HandPoint, HandTurnService, isSamePoint, NOWHERE } from '@axe/application/adventure/hand-turn.service';
import { TableAimService } from '@axe/application/tabletop/table-aim.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { isTypingTarget } from '@axe/core/input/typing-target';
import { ObjectStore } from '@axe/core/sync/object-store';
import { isElementNode } from '@axe/core/util/dom-node';
import { GameCharacter } from '@axe/domain/character/game-character';
import { cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { MAP_PICK_LAYERS } from '@axe/domain/tabletop/pick/faint-pick';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { HUD_CONTROLS } from '@axe/ui/tabletop/hud-controls';

/** The layer of the page the table is drawn in. */
const TABLE_LAYER = '#app-table-layer';
/** How far a press may move and still be one, rather than the table being turned under the hand, in pixels. */
const SLOP_PX = 8;

/** Where on the page a hand points at something, for what it would come to to be told beside it. */
export interface HandSpot {
  readonly x: number;
  readonly y: number;
  /** Whether a finger is there, which covers what is under it. */
  readonly isFinger: boolean;
  /** Whether it has been pressed once, and the next press does it. */
  readonly isPressed: boolean;
}

/** A press on its way: where it went down, on what, and whether a finger's. */
interface Press {
  readonly x: number;
  readonly y: number;
  readonly on: EventTarget | null;
  readonly isFinger: boolean;
}

/**
 * The hand on the table in its turn: what it passes over is pointed at, and what it presses is done, a
 * walk to the cell pressed or what has been taken up on whom or what is pressed. A finger, which passes
 * over nothing, shows first what its press would come to and does it at the second on the same place, as
 * does a mouse where a walk would draw a blow or a friend would be caught.
 *
 * A press is taken to be where it went down: a browser tells of a finger's press at a control near it,
 * which is not what was pressed. One that is none of its business, on a door, on a piece with nothing
 * taken up, or at the end of turning the table, is left to the table.
 */
@Injectable()
export class HandPressService {
  private readonly hand = inject(HandTurnService);
  private readonly aim = inject(TableAimService);
  private readonly pick = inject(TablePickService);
  private readonly store = inject(ObjectStore);

  private readonly where = signal<HandSpot | null>(null);
  /** Where on the page the hand points at something on the table, or null where it points at nothing. */
  readonly spot = this.where.asReadonly();

  private down: Press | null = null;
  private readonly waiting = signal(NOWHERE, { equal: isSamePoint });
  /** What was pressed once and waits for the second press, nothing where nothing does. */
  readonly pressed = this.waiting.asReadonly();
  private frame: number | null = null;
  private passed: PointerEvent | null = null;

  constructor() {
    effect(() => {
      this.hand.armed();
      const isWaiting = this.isListening();
      untracked(() => this.forget(isWaiting));
    });
    effect(() => this.aim.set(this.holdsSomething()));
    const listeners: readonly [string, (event: never) => void][] = [
      ['pointermove', this.onPointerMove],
      ['pointerdown', this.onPointerDown],
      ['pointerup', this.onPointerUp],
      ['click', this.onClick],
      ['contextmenu', this.onContextMenu],
      ['keydown', this.onKeyDown],
    ];
    for (const [type, listener] of listeners) document.addEventListener(type, listener as EventListener, true);
    inject(DestroyRef).onDestroy(() => {
      this.aim.set(false);
      for (const [type, listener] of listeners) document.removeEventListener(type, listener as EventListener, true);
      if (this.frame !== null) cancelAnimationFrame(this.frame);
    });
  }

  /**
   * Presses somebody or somewhere: what that means is done at once where nothing about it calls for a second
   * look, and at the second press where something does. A press on the place itself, which says nothing of
   * what it would come to, calls for one whenever a finger makes it.
   */
  press(at: HandPoint, isUnseen: boolean): void {
    if (!this.isListening() || !this.meansSomething(at)) return;
    if (this.isPlain(at, isUnseen) || isSamePoint(at, this.pressed())) {
      this.doAt(at);
      return;
    }
    this.waiting.set(at);
    this.hand.point(at);
  }

  /** Forgets what was pressed once, as something else is taken up or done. */
  private forget(isWaiting: boolean): void {
    this.waiting.set(NOWHERE);
    this.where.set(null);
    if (!isWaiting) this.hand.point(NOWHERE);
  }

  /** Follows the pointer over the table, once a frame however often it tells of itself. */
  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch' || !this.hand.laidOut()) return;
    this.passed = event;
    this.frame ??= requestAnimationFrame(() => {
      this.frame = null;
      if (this.passed) this.passOver(this.passed);
    });
  };

  /**
   * Points at what the pointer is over, and at nothing once it is over nothing. Where something is to be put
   * at a place the last one stays pointed at, so that the hand may go and say so in the band.
   */
  private passOver(event: PointerEvent): void {
    if (event.buttons !== 0 || !this.isListening()) return;
    const { clientX: x, clientY: y } = event;
    const at = this.isOnTable(event.target, x, y) ? this.pointAt(x, y) : null;
    if (!at || !this.meansSomething(at)) {
      if (this.where() === null) return;
      this.where.set(null);
      if (this.hand.armed()?.asks !== 'place') this.hand.point(this.pressed());
      return;
    }
    if (!isSamePoint(at, this.pressed())) this.waiting.set(NOWHERE);
    this.hand.point(at);
    this.where.set({ x, y, isFinger: false, isPressed: !isSamePoint(this.pressed(), NOWHERE) });
  }

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.down = { x: event.clientX, y: event.clientY, on: event.target, isFinger: event.pointerType === 'touch' };
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    const { down } = this;
    if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > SLOP_PX) this.down = null;
  };

  private readonly onClick = (event: MouseEvent): void => {
    const { down } = this;
    this.down = null;
    if (!down || event.detail < 1 || !this.isListening()) return;
    const { x, y, isFinger } = down;
    if (!this.isOnTable(down.on, x, y)) return;
    const at = this.pointAt(x, y);
    if (!at || !this.meansSomething(at)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.press(at, isFinger);
    if (isSamePoint(at, this.pressed())) this.where.set({ x, y, isFinger, isPressed: true });
  };

  private readonly onContextMenu = (event: MouseEvent): void => {
    if (!this.holdsSomething() || !this.isOnTable(event.target, event.clientX, event.clientY)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.hand.putDown();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || !this.holdsSomething() || isTypingTarget(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.hand.putDown();
  };

  /** Whether a press on the table is the hand's to hear: its turn is laid out, and nothing of it going on. */
  private isListening(): boolean {
    return this.hand.laidOut() !== null && !this.hand.isBusy();
  }

  /** Whether something taken up waits to be pointed, with the table the hand's to point it at. */
  private holdsSomething(): boolean {
    return this.hand.laidOut() !== null && this.hand.armed() !== null;
  }

  /** Whether a press there is the hand's: on ground to walk to, or on whom or what something taken up is for. */
  private meansSomething({ who, cell }: HandPoint): boolean {
    const armed = this.hand.armed();
    if (!armed) return who === null && cell !== null && this.hand.laidOut()!.reach.cells.includes(cell);
    if (armed.asks === 'place') return cell !== null && this.hand.takenAt(cell) !== null;
    if (armed.asks === 'around') return cell !== null && (this.hand.taken()?.cells.includes(cell) ?? false);
    return this.hand.prospects().some((one) => one.who === who);
  }

  /** Whether one press will do, there being nothing about it a hand might want to see first. */
  private isPlain({ who, cell }: HandPoint, isUnseen: boolean): boolean {
    const armed = this.hand.armed();
    if (armed && this.hand.isPicking()) return true;
    if (isUnseen) return false;
    if (!armed) return !this.hand.laidOut()!.reach.isDaring(cell!);
    if (armed.asks !== 'place' && armed.asks !== 'around') {
      return !this.hand.prospects().find((one) => one.who === who)!.isDaring;
    }
    return !this.hand.takenAt(cell!)!.caught.some(({ isFriend }) => isFriend);
  }

  private doAt({ who, cell }: HandPoint): void {
    const armed = this.hand.armed();
    if (!armed) this.hand.walkTo(cell!);
    else if (armed.asks === 'place' || armed.asks === 'around') this.hand.turnOnCell(cell!);
    else if (this.hand.isPicking()) this.hand.pick(who!);
    else this.hand.turnOn(who!);
  }

  /** What of the adventure is at a point of the page, or null for a thing of the table that is none of it. */
  private pointAt(clientX: number, clientY: number): HandPoint | null {
    const { board } = this.hand.laidOut()!;
    const hit = this.pick.pressedAt(clientX, clientY);
    const thing = hit && this.store.get(hit.target.id);
    if (thing instanceof GameCharacter) {
      const one = board.cast.find(({ piece }) => piece === thing);
      return one ? { who: one.mark, cell: one.fighter.at } : null;
    }
    if (hit && !MAP_PICK_LAYERS.includes(hit.target.layer)) return null;
    if (thing instanceof Terrain && (thing.isDoor || thing.isPressable)) return null;
    const { x, y } = this.pick.landingAt(clientX, clientY);
    const cell = cellIndexAt(board.grid, x, y);
    return cell < 0 ? null : { who: null, cell };
  }

  /** Whether a press is on the table itself rather than on a control over it. */
  private isOnTable(on: EventTarget | null, clientX: number, clientY: number): boolean {
    if (!isElementNode(on) || !on.closest(TABLE_LAYER) || on.closest(HUD_CONTROLS)) return false;
    return this.pick.faceAt(clientX, clientY, { stopsAt: () => true }) !== null;
  }
}

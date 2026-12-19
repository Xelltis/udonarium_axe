import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AdventureWardenService } from '@axe/application/adventure/adventure-warden.service';
import { type HandPoint, HandTurnService, isSamePoint, NOWHERE } from '@axe/application/adventure/hand-turn.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TableAimService } from '@axe/application/tabletop/table-aim.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { isTypingTarget } from '@axe/core/input/typing-target';
import { ObjectStore } from '@axe/core/sync/object-store';
import { cellOf } from '@axe/domain/adventure/run-board';
import { GameCharacter } from '@axe/domain/character/game-character';
import { cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { MAP_PICK_LAYERS } from '@axe/domain/tabletop/pick/faint-pick';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { isOnTable, SLOP_PX } from '@axe/features/dungeon-run/table-press';

/** Where on the page a hand points at something, for what it would come to to be told beside it. */
export interface HandSpot {
  readonly x: number;
  readonly y: number;
  /** Whether a finger is there, which covers what is under it. */
  readonly isFinger: boolean;
  /** Whether it has been pressed once, and the next press does it. */
  readonly isPressed: boolean;
  /** Where the pointer carrying a piece set out from, for what is told of it to keep clear of the way it came. */
  readonly from?: { readonly x: number; readonly y: number };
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
 * The piece whose turn it is, carried, points at where it would be put down, and put down where its walk
 * would draw a blow, it is asked about first, with the way there pointed meanwhile: a press on the same
 * place, or the button for it, walks it, and Esc, a press elsewhere or the button for that drops it.
 *
 * A press is taken to be where it went down: a browser tells of a finger's press at a control near it,
 * which is not what was pressed. One that is none of its business, on a door, on a piece with nothing
 * taken up, or at the end of turning the table, is left to the table.
 */
@Injectable()
export class HandPressService {
  private readonly hand = inject(HandTurnService);
  private readonly warden = inject(AdventureWardenService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly aim = inject(TableAimService);
  private readonly pick = inject(TablePickService);
  private readonly store = inject(ObjectStore);

  private readonly where = signal<HandSpot | null>(null);
  /** Where on the page a piece was put down that is asked about. */
  private readonly dropped = signal<HandSpot | null>(null);
  /** Where on the page the hand points at something on the table, or null where it points at nothing. */
  readonly spot = computed(() => (this.hand.offered() === null ? this.where() : this.dropped()));

  private down: Press | null = null;
  private readonly waiting = signal(NOWHERE, { equal: isSamePoint });
  /** What was pressed once and waits for the second press, or a walk asked about; nothing where nothing does. */
  readonly pressed = computed<HandPoint>(() => {
    const cell = this.hand.offered();
    return cell === null ? this.waiting() : { who: null, cell };
  });

  /** The cell the piece whose turn it is stands over while the hand carries it, or null while it does not. */
  private readonly carriedCell = computed<number | null>(() => {
    const carry = this.warden.carry();
    const turn = this.hand.laidOut();
    if (!carry || !turn || carry.piece !== turn.current.piece) return null;
    this.objectChange.versionOf(carry.piece.identifier)();
    return cellOf(carry.piece, turn.board.grid);
  });
  /** Whether the hand carries the piece whose turn it is. */
  readonly isCarrying = computed(() => this.carriedCell() !== null);
  /** Whether the hand carried the piece whose turn it is as the cell it stood over was last heard of. */
  private wasCarrying = false;
  /** Where on the page the pointer carrying it was last. */
  private carriedAt: HandSpot | null = null;
  private frame: number | null = null;
  private passed: PointerEvent | null = null;

  constructor() {
    effect(() => {
      this.hand.armed();
      const isWaiting = this.isListening();
      untracked(() => this.forget(isWaiting));
    });
    effect(() => this.aim.set(this.holdsSomething()));
    effect(() => {
      const cell = this.carriedCell();
      untracked(() => this.follow(cell));
    });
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
    if (this.hand.offered() !== null && !isSamePoint(at, this.pressed())) this.hand.putDown();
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

  /**
   * Points at the cell the piece whose turn it is stands over while the hand carries it. Once it is put
   * down, the walk asked about is told of where it was put down, and with none, nothing is pointed at.
   */
  private follow(cell: number | null): void {
    if (cell !== null) {
      if (!this.wasCarrying) this.waiting.set(NOWHERE);
      this.wasCarrying = true;
      this.hand.point({ who: null, cell });
      return;
    }
    if (!this.wasCarrying) return;
    this.wasCarrying = false;
    const at = this.carriedAt;
    this.carriedAt = null;
    this.dropped.set(at && { ...at, isPressed: true });
    this.where.set(null);
    if (this.hand.offered() === null) this.hand.point(NOWHERE);
  }

  /** Follows the pointer over the table, once a frame however often it tells of itself. */
  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.carriedCell() !== null) {
      const { clientX: x, clientY: y } = event;
      const from = this.down ? { x: this.down.x, y: this.down.y } : undefined;
      this.carriedAt = { x, y, isFinger: event.pointerType === 'touch', isPressed: false, from };
      this.where.set(this.carriedAt);
      return;
    }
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
    if (event.buttons !== 0 || !this.isListening() || this.hand.offered() !== null) return;
    const { clientX: x, clientY: y } = event;
    const at = isOnTable(this.pick, event.target, x, y) ? this.pointAt(x, y) : null;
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
    if (!isOnTable(this.pick, down.on, x, y)) return;
    const at = this.pointAt(x, y);
    if (!at || !this.meansSomething(at)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.press(at, isFinger);
    if (isSamePoint(at, this.pressed())) this.where.set({ x, y, isFinger, isPressed: true });
  };

  private readonly onContextMenu = (event: MouseEvent): void => {
    if (!this.holdsSomething() && !this.isAsking()) return;
    if (!isOnTable(this.pick, event.target, event.clientX, event.clientY)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.hand.putDown();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || isTypingTarget(event.target)) return;
    if (!this.holdsSomething() && !this.isAsking()) return;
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

  /** Whether a walk put down is asked about, with the table the hand's to answer on. */
  private isAsking(): boolean {
    return this.hand.laidOut() !== null && this.hand.offered() !== null;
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
}

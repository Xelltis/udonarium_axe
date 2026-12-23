import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AdventureWardenService } from '@axe/application/adventure/adventure-warden.service';
import { HandPlacesService } from '@axe/application/adventure/hand-places.service';
import { type HandPoint, HandTurnService, isSamePoint, NOWHERE } from '@axe/application/adventure/hand-turn.service';
import { HandWallService } from '@axe/application/adventure/hand-wall.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TableAimService } from '@axe/application/tabletop/table-aim.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { isTypingTarget } from '@axe/core/input/typing-target';
import { ObjectStore } from '@axe/core/sync/object-store';
import { cellOf } from '@axe/domain/adventure/run-board';
import { GameCharacter } from '@axe/domain/character/game-character';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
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
 * does a mouse where a walk would draw a blow or a friend would be caught, or where a store of healing is drawn
 * on, for how much to be chosen first, or something of theirs is carried off, for where to be chosen first by a press
 * on a cell it may go to; that waits until somebody else is pressed. The places of a spell that comes in several are put,
 * and taken away again, at one press each, as nothing is cast by it.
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
  private readonly walls = inject(HandWallService);
  private readonly places = inject(HandPlacesService);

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
    if (this.walls.stage() !== null) {
      this.pressWall(at, isUnseen);
      return;
    }
    if (this.places.isPutting()) return this.places.press(at.cell);
    if (this.picksOut(at)) {
      this.hand.togglePick(this.pressed().cell!, at.who!);
      return;
    }
    const put = this.carriedTo(at);
    if (put !== null) {
      this.hand.carry({ cell: put });
      return;
    }
    if (this.hand.offered() !== null && !isSamePoint(at, this.pressed())) this.hand.putDown();
    if (this.isPlain(at, isUnseen) || isSamePoint(at, this.pressed())) {
      this.doAt(at);
      return;
    }
    this.waiting.set(at);
    this.hand.point(at);
    this.hand.drawAfresh();
  }

  /** Presses somewhere, or somebody, for the wall being laid (see `HandWallService.wantsLook`). */
  private pressWall(at: HandPoint, isUnseen: boolean): void {
    const isWaiting = this.walls.wantsLook(at, isUnseen) && !isSamePoint(at, this.pressed());
    this.waiting.set(isWaiting ? at : NOWHERE);
    this.hand.point(at);
    if (!isWaiting) this.walls.press(at);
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
    if (event.buttons !== 0 || !this.isListening() || this.hand.offered() !== null || this.isPicking()) return;
    const { clientX: x, clientY: y } = event;
    const at = isOnTable(this.pick, event.target, x, y) ? this.meantAt(x, y) : null;
    if (!at || !this.meansSomething(at)) {
      if (this.where() === null) return;
      this.where.set(null);
      if (this.hand.armed()?.asks !== 'place') this.hand.point(this.pressed());
      return;
    }
    const armed = this.hand.armed();
    if (!isSamePoint(at, this.pressed()) && !armed?.pooled && !armed?.carries) this.waiting.set(NOWHERE);
    this.hand.point(at);
    this.where.set({ x, y, isFinger: false, isPressed: isSamePoint(this.pressed(), at) });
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
    const at = this.meantAt(x, y);
    if (!at || !this.meansSomething(at)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.press(at, isFinger);
    const isPressed = isSamePoint(at, this.pressed());
    if (isPressed || this.walls.stage() !== null || this.places.isPutting())
      this.where.set({ x, y, isFinger, isPressed });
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

  /** Whether something taken up waits to be pointed, or chosen to get ready to do, with the table the hand's. */
  private holdsSomething(): boolean {
    return this.hand.laidOut() !== null && (this.hand.armed() !== null || this.hand.isPoising());
  }

  /** Whether a walk put down is asked about, with the table the hand's to answer on. */
  private isAsking(): boolean {
    return this.hand.laidOut() !== null && this.hand.offered() !== null;
  }

  /** Whether a press there is the hand's: on ground to walk to, or on whom or what something taken up is for. */
  private meansSomething({ who, cell }: HandPoint): boolean {
    const armed = this.hand.armed();
    if (this.walls.stage() !== null) return this.walls.takes({ who, cell });
    if (this.places.isPutting()) return this.places.takes(cell);
    if (!armed) {
      return !this.hand.isPoising() && who === null && cell !== null && this.hand.laidOut()!.reach.cells.includes(cell);
    }
    if (armed.asks === 'place') {
      return this.picksOut({ who, cell }) || (cell !== null && this.hand.takenAt(cell) !== null);
    }
    if (armed.asks === 'around') {
      return this.picksOut({ who, cell }) || (cell !== null && (this.hand.taken()?.cells.includes(cell) ?? false));
    }
    return this.hand.prospects().some((one) => one.who === who) || this.carriedTo({ who, cell }) !== null;
  }

  /**
   * Where a press there chooses to carry off what of the one pressed to (see `HandTurnService.carryOf`): on a cell
   * what is carried off may be put on, or that its space takes in, and not on somebody what has been taken up could
   * be turned on instead; null where it chooses nothing.
   */
  private carriedTo({ who, cell }: HandPoint): number | null {
    const { who: pressed } = this.pressed();
    if (pressed === null || cell === null || this.hand.prospects().some((one) => one.who === who)) return null;
    return this.hand.carryOf(pressed)?.putAt(cell) ?? null;
  }

  /**
   * Whether what has been taken up waits, put at the cell pressed, for whom of those it catches to be picked (see
   * `HandTurnService.picksAt`), the place staying where it was put wherever the pointer goes.
   */
  private isPicking(): boolean {
    const { cell } = this.pressed();
    return cell !== null && this.hand.armed()?.picks !== undefined;
  }

  /** Whether a press there picks somebody out, or leaves them out again, of whom the place pressed catches. */
  private picksOut({ who }: HandPoint): boolean {
    const { cell } = this.pressed();
    if (who === null || !this.isPicking()) return false;
    return this.hand.picksAt(cell!)?.ones.some((one) => one.who === who) ?? false;
  }

  /** Whether one press will do, there being nothing about it a hand might want to see first. */
  private isPlain({ who, cell }: HandPoint, isUnseen: boolean): boolean {
    const armed = this.hand.armed();
    if (armed && this.hand.isPicking()) return true;
    if (armed?.carries || armed?.picks) return false;
    if (isUnseen) return false;
    if (!armed) return !this.hand.laidOut()!.reach.isDaring(cell!);
    if (armed.asks !== 'place' && armed.asks !== 'around') {
      return !armed.pooled && !this.hand.prospects().find((one) => one.who === who)!.isDaring;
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

  /** What a press at a point of the page is for (see `HandTurnService.aimedAt`), or null for none of the adventure. */
  private meantAt(clientX: number, clientY: number): HandPoint | null {
    const at = this.pointAt(clientX, clientY);
    const isLaying = this.walls.stage() !== null;
    if (!at || (!isLaying && !this.places.isPutting())) return at && this.hand.aimedAt(at);
    const { board, battle } = this.hand.laidOut()!;
    const { x, y } = this.pick.landingAt(clientX, clientY);
    const landing = cellIndexAt(board.grid, x, y);
    if (isLaying) return this.walls.pointFor(at, landing);
    const one = at.who === null ? undefined : fighterOf(battle, at.who);
    const isOnIt = one !== undefined && footprintOf(battle.ground.grid, one).includes(landing);
    return { who: null, cell: isOnIt ? landing : at.cell };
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

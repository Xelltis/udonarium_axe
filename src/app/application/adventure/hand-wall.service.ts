import { computed, inject, Injectable, linkedSignal } from '@angular/core';
import { type HandPoint, HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import type { TakenOne } from '@axe/domain/rules5e/hand';
import { hungAboutBy, wallChoicesBy, wallDrawnBy, wallSeenBy, wallStartsBy } from '@axe/domain/rules5e/hand-wall';
import type { WallSeen } from '@axe/domain/rules5e/standing-looks';
import type { WallChoices, WallDrawn, WallLifted, WallShove, WallStop } from '@axe/domain/rules5e/wall-hand';
import type { WallLaid, WallLift, WallSide } from '@axe/domain/rules5e/walls';

/**
 * How far a hand has come with a wall: it is to `start` it, to `draw` it on from there, or to say where those it cuts
 * are `pushed`; or it `spares` some of those about, wherever it had come to.
 */
export type WallStage = 'start' | 'draw' | 'push' | 'spare';

/** What of a wall a hand has settled so far. */
interface Laying {
  /** What it is of, by what is taken up: what tells one spell and way of it from another. */
  readonly of: string | null;
  readonly points: readonly number[];
  readonly side: WallSide | null;
  readonly isFlat: boolean;
  /** Whether it is a ramp down into a pit. */
  readonly isRamp: boolean;
  /** Whether a globe is laid on the ground though it is begun under somebody up off that. */
  readonly isLow: boolean;
  /** How many feet up off the ground it is hung. */
  readonly up: number;
  /** To which side of it those one hung flat cuts are put that were told, by their marks. */
  readonly lifts: Readonly<Record<string, WallLift>>;
  /** Whom it lets by, by their marks, or null for all of the caster's side. */
  readonly spares: readonly string[] | null;
  readonly isSparing: boolean;
  /** Where those it cuts are pushed to that were told, by their marks, in the order they were. */
  readonly pushes: readonly (readonly [who: string, cell: number])[];
  /** Whether it is laid as it is to be, but for where those it cuts are pushed. */
  readonly isLaid: boolean;
}

const NOT_BEGUN: Omit<Laying, 'of'> = {
  points: [],
  side: null,
  isFlat: false,
  isRamp: false,
  isLow: false,
  up: 0,
  lifts: {},
  spares: null,
  isSparing: false,
  pushes: [],
  isLaid: false,
};

/** One of those about, and whether a wall lets it by. */
export interface WallSpared {
  readonly who: string;
  readonly isFriend: boolean;
  readonly isOn: boolean;
}

/**
 * The wall a hand lays of what it has taken up, before it is cast: where it starts, the corners it turns, the side it
 * burns on, and whom it lets by and pushes where. It is drawn on from the last point pressed to whatever the hand
 * points at, for all of it to be seen before it is settled. What is settled of it stays as the level it is cast at is
 * changed, and begins anew with the shape of it.
 */
@Injectable({ providedIn: 'root' })
export class HandWallService {
  private readonly hand = inject(HandTurnService);

  /** What has been taken up that raises a wall, or null while nothing has. */
  private readonly armed = computed(() => {
    const armed = this.hand.armed();
    return armed?.asks === 'wall' ? armed : null;
  });

  private readonly of = computed(() => {
    const armed = this.armed();
    return armed && [this.hand.turn()?.current.mark, armed.sort, armed.name, armed.way ?? ''].join('/');
  });

  private readonly laying = linkedSignal<string | null, Laying>({
    source: this.of,
    computation: (of, previous) => {
      const kept = previous && of !== null && spellIn(of) === spellIn(previous.source) ? previous.value : null;
      return { ...NOT_BEGUN, of, spares: kept?.spares ?? null };
    },
  });

  /** What there is to settle of the wall that has been taken up, or null while none has. */
  readonly choices = computed<WallChoices | null>(() => {
    const turn = this.hand.turn();
    const armed = this.armed();
    return turn && armed && wallChoicesBy(turn.battle, turn.current.fighter, armed.key);
  });

  /** The side it burns on, or opens on, or null for one alike on both. */
  readonly side = computed<WallSide | null>(() => this.laying().side ?? this.choices()?.sides[0] ?? null);
  /** Whether it is laid flat. */
  readonly isFlat = computed(() => this.laying().isFlat && this.choices()?.lies === true);
  /** Whether it is a ramp down into an open pit. */
  readonly isRamp = computed(() => this.laying().isRamp && this.choices()?.slopes === true);
  /** How many feet up off the ground it is hung, as its caster has it. */
  readonly up = computed(() => Math.min(this.laying().up, this.choices()?.highest ?? 0));
  /**
   * Whom a globe begun where it was could be hung about, up off the ground, by their mark, or null where nobody, or
   * where it is told how high it hangs.
   */
  readonly aloft = computed<string | null>(() => {
    const turn = this.hand.turn();
    const armed = this.armed();
    const [middle] = this.laying().points;
    if (!turn || !armed || middle === undefined || !this.choices()?.hangs || this.up() > 0) return null;
    return hungAboutBy(turn.battle, turn.current.fighter, armed.key, middle);
  });
  /** Whether it is hung about somebody up off the ground (see {@link aloft}). */
  readonly isHung = computed(() => this.aloft() !== null && !this.laying().isLow);
  /** How many points of it have been pressed. */
  readonly pressed = computed(() => this.laying().points.length);
  /** Whether anything has been pressed that may be taken back. */
  readonly mayUndo = computed(() => this.choices() !== null && this.laying().points.length > 0);

  readonly stage = computed<WallStage | null>(() => {
    if (!this.choices()) return null;
    const { points, isSparing, isLaid } = this.laying();
    if (isSparing) return 'spare';
    return isLaid ? 'push' : points.length > 0 ? 'draw' : 'start';
  });

  /** The wall as it is settled so far, not drawn on to anything. */
  private readonly laid = computed<WallLaid>(() => {
    const { points, spares, pushes, lifts } = this.laying();
    const side = this.side();
    const up = this.up();
    const about = this.isHung() ? this.aloft() : null;
    return {
      points,
      ...(about === null ? {} : { about }),
      ...(up > 0 ? { up } : {}),
      ...(up > 0 && Object.keys(lifts).length > 0 ? { lifts } : {}),
      ...(side ? { side } : {}),
      ...(this.isFlat() ? { flat: true as const } : {}),
      ...(this.isRamp() ? { slopes: true as const } : {}),
      ...(spares && this.choices()?.spares ? { spares } : {}),
      ...(pushes.length > 0 ? { pushes: Object.fromEntries(pushes) } : {}),
    };
  });

  /** Every cell it may be begun at, while it is to be; none once it is. */
  readonly starts = computed<ReadonlySet<number>>(() => {
    const turn = this.hand.turn();
    const armed = this.armed();
    if (!turn || !armed || this.stage() !== 'start') return new Set();
    const { flat, slopes, up } = this.laid();
    return new Set(wallStartsBy(turn.battle, turn.current.fighter, armed.key, { flat, slopes, up }));
  });

  /** The wall as it stands now: drawn on to the cell pointed at, till it is laid; null before it is begun. */
  readonly drawn = computed<WallDrawn | null>(() => {
    const cell = this.stage() === 'draw' ? this.hand.pointed().cell : null;
    return this.laying().points.length > 0 ? this.drawnTo(cell) : null;
  });

  /** The wall as it would be seen standing where it is drawn now, or null while there is none of it to see. */
  readonly rising = computed<WallSeen | null>(() => {
    const turn = this.hand.turn();
    const armed = this.armed();
    const drawn = this.drawn();
    if (!turn || !armed || !drawn || drawn.cells.length < 1) return null;
    return wallSeenBy(turn.battle, turn.current.fighter, armed.key, drawn);
  });

  /** Why it may not be begun at the cell pointed at, before it is begun, or null where it may. */
  readonly refusal = computed<WallStop | null>(() => {
    const { cell } = this.hand.pointed();
    if (this.stage() !== 'start' || cell === null || this.starts().has(cell)) return null;
    const { stop } = this.drawnBy({ ...this.laid(), points: [cell] }) ?? {};
    return stop === undefined || stop === 'bent' ? 'far' : stop;
  });

  /** Whom it is to be told next where to push, and where that one may go, once it is laid. */
  readonly pushing = computed<WallShove | null>(() => {
    if (this.stage() !== 'push') return null;
    const told = new Set(this.laying().pushes.map(([who]) => who));
    return this.drawn()?.pushed.find(({ who, offers }) => offers.length > 1 && !told.has(who)) ?? null;
  });

  /** Those one hung flat cuts who may be put to either side of it, as it is drawn now. */
  readonly lifting = computed<readonly WallLifted[]>(
    () => this.drawn()?.lifted.filter(({ offers }) => offers.length > 1) ?? []
  );

  /** Those about whom it may let by, its caster left out, or none for one that lets by nobody. */
  readonly spared = computed<readonly WallSpared[]>(() => {
    const turn = this.hand.turn();
    if (!turn || !this.choices()?.spares) return [];
    const { spares } = this.laying();
    const { fighter } = turn.current;
    return turn.battle.fighters
      .filter((one) => one.id !== fighter.id && !one.dead && !one.gone)
      .map(({ id, side }) => {
        const isFriend = side === fighter.side;
        return { who: id, isFriend, isOn: spares ? spares.includes(id) : isFriend };
      });
  });

  /** Those its caster knows of whom it harms as it appears, as it is drawn now. */
  readonly taken = computed<readonly TakenOne[]>(() => {
    const turn = this.hand.turn();
    const caught = this.drawn()?.caught ?? [];
    if (!turn || caught.length < 1) return [];
    return turn.battle.fighters
      .filter(({ id }) => caught.includes(id))
      .map(({ id, side }) => ({ who: id, isFriend: side === turn.current.fighter.side }));
  });

  /** How many of either side those are, or null where it is nobody. */
  readonly caught = computed(() => {
    const taken = this.taken();
    const friends = taken.filter(({ isFriend }) => isFriend).length;
    return taken.length > 0 ? { foes: taken.length - friends, friends } : null;
  });

  /** Whether it may be cast as it stands now. */
  readonly isReady = computed(() => this.drawn()?.isReady === true && this.stage() !== 'spare');

  /** Has it burn, or open, on another side. */
  turnTo(side: WallSide): void {
    this.laying.update((now) => ({ ...now, side }));
  }

  /** Has it laid flat or upright, begun anew. */
  layFlat(isFlat: boolean): void {
    this.laying.update(({ of, side, spares, up }) => ({ ...NOT_BEGUN, of, side, spares, up, isFlat }));
  }

  /** Has it laid as a ramp down into an open pit, begun anew. */
  slope(): void {
    this.layFlat(false);
    this.laying.update((now) => ({ ...now, isRamp: true }));
  }

  /** Has it hung so many feet higher or lower than it is, no lower than the ground and no higher than it may be. */
  raise(feet: number): void {
    const { highest = 0 } = this.choices() ?? {};
    const up = Math.max(0, Math.min(highest, this.up() + feet));
    this.laying.update((now) => ({ ...now, up, pushes: [], isLaid: false }));
  }

  /** Has one that it cuts, hung flat, put to a side of it. */
  lift(who: string, side: WallLift): void {
    this.laying.update((now) => ({ ...now, lifts: { ...now.lifts, [who]: side } }));
  }

  /** Has a globe hang about somebody up off the ground it was begun under, or lie on the ground beneath. */
  hang(isHung: boolean): void {
    this.laying.update((now) => ({ ...now, isLow: !isHung, pushes: [], isLaid: false }));
  }

  /** Begins or ends the picking of those it lets by. */
  spare(isSparing: boolean): void {
    this.laying.update((now) => ({ ...now, isSparing }));
  }

  /** Takes back the last thing pressed: where one was pushed to, that it was laid, or the last point of it. */
  undo(): void {
    this.laying.update((now) => {
      if (now.pushes.length > 0) return { ...now, pushes: now.pushes.slice(0, -1) };
      if (now.isLaid) return { ...now, isLaid: false, points: this.turns() ? now.points : now.points.slice(0, 1) };
      return { ...now, points: now.points.slice(0, -1) };
    });
  }

  /**
   * What of what is at a point a press there is for: whom, as those it lets by are picked, and the cell otherwise. One
   * pressed who takes up several cells is pressed at the cell of them the ground there is of.
   */
  pointFor({ who, cell }: HandPoint, landing: number): HandPoint {
    if (this.stage() === 'spare') return { who: this.spared().some((one) => one.who === who) ? who : null, cell: null };
    const turn = this.hand.turn();
    const one = turn?.battle.fighters.find(({ id }) => id === who);
    const isOnIt = turn && one && footprintOf(turn.battle.ground.grid, one).includes(landing);
    const at = isOnIt ? landing : cell;
    return { who: null, cell: (at !== null && this.pushing() ? this.offerAt(at) : null) ?? at };
  }

  /** Whether a press at a point does anything. */
  takes({ who, cell }: HandPoint): boolean {
    if (this.stage() === 'spare') return who !== null;
    if (cell === null) return false;
    return this.stage() === 'push' ? this.offerAt(cell) !== null : true;
  }

  /**
   * Whether a press there casts it at once with something to be seen first: where a finger makes it, which has seen
   * nothing of it yet, or where it would harm somebody of its caster's own side.
   */
  wantsLook({ cell }: HandPoint, isUnseen: boolean): boolean {
    if (cell === null || this.stage() === 'spare') return false;
    if (this.stage() === 'push') return isUnseen && this.awaitingPush() < 2;
    if (this.stage() !== 'draw' || this.isPressedLast(cell)) return false;
    const drawn = this.drawnTo(cell);
    if (!drawn?.isReady || !this.isLast(drawn) || this.asksWhither(drawn)) return false;
    return isUnseen || this.catchesFriend(drawn);
  }

  /** Has what a press at a point means be done. */
  press({ who, cell }: HandPoint): void {
    const stage = this.stage();
    if (stage === 'spare') this.toggle(who);
    else if (cell === null) return;
    else if (stage === 'push') this.push(cell);
    else if (stage === 'draw') this.drawOn(cell);
    else if (this.starts().has(cell)) this.laying.update((now) => ({ ...now, points: [cell] }));
  }

  /** Lays it as it is drawn now, and casts it once nobody it cuts is left to be told where to push. */
  settle(): void {
    const drawn = this.drawn();
    if (drawn && this.isReady()) this.lay(drawn, this.stage() === 'push');
  }

  /** Whether it catches somebody of its caster's side as it appears. */
  private catchesFriend({ caught }: WallDrawn): boolean {
    const turn = this.hand.turn();
    return (
      turn?.battle.fighters.some(({ id, side }) => side === turn.current.fighter.side && caught.includes(id)) ?? false
    );
  }

  private drawnTo(cell: number | null): WallDrawn | null {
    return this.drawnBy(this.laid(), cell ?? undefined);
  }

  private drawnBy(laid: WallLaid, to?: number): WallDrawn | null {
    const turn = this.hand.turn();
    const armed = this.armed();
    return turn && armed && wallDrawnBy(turn.battle, turn.current.fighter, armed.key, laid, to);
  }

  private turns(): boolean {
    return this.choices()?.turns === true;
  }

  /** Whether a cell was the last one pressed, so that pressing it again settles the wall as it is. */
  private isPressedLast(cell: number): boolean {
    const { points } = this.laying();
    return points[points.length - 1] === cell && (points.length > 1 || this.choices()?.isRound === true);
  }

  /** Whether the wall drawn on to a cell is the whole of it: it turns no corners, or there is no more of it to lay. */
  private isLast({ isSpent }: WallDrawn): boolean {
    return !this.turns() || isSpent;
  }

  private asksWhither({ pushed }: WallDrawn): boolean {
    return pushed.some(({ offers }) => offers.length > 1);
  }

  private drawOn(cell: number): void {
    const { points } = this.laying();
    const isAgain = this.isPressedLast(cell);
    if (points.length === 1 && points[0] === cell && !isAgain) return;
    const drawn = this.drawnTo(cell);
    if (!drawn?.isReady) return;
    if (isAgain || this.isLast(drawn)) this.lay(drawn, false);
    else this.laying.update((now) => ({ ...now, points: drawn.laid.points }));
  }

  private lay(drawn: WallDrawn, isTold: boolean): void {
    if (!isTold && this.asksWhither(drawn)) {
      this.laying.update((now) => ({ ...now, points: drawn.laid.points, isLaid: true }));
      return;
    }
    this.hand.layWall(drawn.laid);
  }

  /** How many of those it cuts are yet to be told where to push. */
  private awaitingPush(): number {
    const told = new Set(this.laying().pushes.map(([who]) => who));
    return this.drawn()?.pushed.filter(({ who, offers }) => offers.length > 1 && !told.has(who)).length ?? 0;
  }

  /**
   * Where the one to be pushed next would be put by a press on a cell, which any of the space it would take does for.
   */
  private offerAt(cell: number): number | null {
    const turn = this.hand.turn();
    const pushing = this.pushing();
    const one = turn?.battle.fighters.find(({ id }) => id === pushing?.who);
    if (!turn || !pushing || !one) return null;
    const { grid } = turn.battle.ground;
    return (
      pushing.offers.find((at) => at === cell) ??
      pushing.offers.find((at) => footprintOf(grid, { at, span: one.span }).includes(cell)) ??
      null
    );
  }

  private push(cell: number): void {
    const pushing = this.pushing();
    const at = this.offerAt(cell);
    if (!pushing || at === null) return;
    this.laying.update((now) => ({ ...now, pushes: [...now.pushes, [pushing.who, at] as const] }));
    if (!this.pushing()) this.settle();
  }

  private toggle(who: string | null): void {
    const spared = this.spared();
    if (!spared.some((one) => one.who === who)) return;
    const spares = spared.filter((one) => (one.who === who ? !one.isOn : one.isOn)).map((one) => one.who);
    this.laying.update((now) => ({ ...now, spares }));
  }
}

/** The spell what is laid is of, whatever the way of it. */
function spellIn(of: string | null): string | undefined {
  return of?.split('/').slice(0, 3).join('/');
}

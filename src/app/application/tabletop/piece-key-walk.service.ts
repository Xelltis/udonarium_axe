import { DestroyRef, inject, Injectable } from '@angular/core';
import { EngagementZoneService } from '@axe/application/tabletop/engagement-zone.service';
import { type FollowedAction, TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import { MoveRefusalService } from '@axe/application/tabletop/move-refusal.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { PieceWalkService } from '@axe/application/tabletop/piece-walk.service';
import { RideService } from '@axe/application/tabletop/ride.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import {
  directionOf,
  type FirstPersonMove,
  headingVector,
  latticeOf,
  offersMove,
  rotateOfFacing,
} from '@axe/domain/tabletop/first-person/first-person-lattice';
import { boundBelow } from '@axe/domain/tabletop/move/piece-bonds';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { benchIdOf, boardSurfaceOf, standsInPlay, surfaceOf } from '@axe/domain/tabletop/tabletop-object';

/** How long after its last step a walk by keys counts as come to rest, in milliseconds. */
export const KEY_WALK_RESTS_MS = 700;

/** The least time between the steps of a key held down, in milliseconds, so that it can be let go of where it is meant to. */
export const HELD_STEP_MS = 140;

/** Which way a key asks pieces to go: `move` from a bearing, clockwise from the top of the board in degrees. */
export interface KeyStep {
  readonly bearing: number;
  readonly move: FirstPersonMove;
  /** Whether it comes of the key being held down rather than pressed. */
  readonly held: boolean;
}

/** Pieces being walked about by keys, from their first step until they have stood still for a moment. */
interface KeyWalk {
  readonly pieces: readonly GameCharacter[];
  readonly followed: FollowedAction;
  /** Those that have gone anywhere. */
  readonly walked: Set<GameCharacter>;
  rest: ReturnType<typeof setTimeout> | undefined;
  /** Whether a step of it is being taken just now, which it does not end in the middle of. */
  isStepping: boolean;
  /** How it is to end once that step has been taken; null while it goes on. */
  ending: KeyWalkEnding | null;
}

/** Whether a walk by keys came to rest where its pieces stand, or was called off by the reader taking it back. */
type KeyWalkEnding = 'rested' | 'calledOff';

/**
 * Walks the pieces picked on the table a step at a time as keys are pressed, together and as far as each
 * may go. Steps taken one after another are one action to take back, and what follows from where a piece
 * stands, as ground that goes off under it or a fight offered, waits until it has come to rest; a walk taken
 * back before that never did.
 *
 * While a move is being worked out, and in a room that has every move worked out first, a key draws the way
 * on by a step instead of moving the piece.
 */
@Injectable({ providedIn: 'root' })
export class PieceKeyWalkService {
  private readonly planner = inject(MovePlannerService);
  private readonly refusals = inject(MoveRefusalService);
  private readonly walks = inject(PieceWalkService);
  private readonly history = inject(TableHistoryService);
  private readonly links = inject(PieceLinksService);
  private readonly ride = inject(RideService);
  private readonly zones = inject(EngagementZoneService);
  private readonly snackbar = inject(SnackbarService);
  private readonly objectStore = inject(ObjectStore);

  private walk: KeyWalk | null = null;
  private busy = false;
  /** When a step was last asked for, by the clock of the page. */
  private steppedAt = Number.NEGATIVE_INFINITY;
  /** The step asked for last while another is being taken, which is taken next. */
  private queued: (() => Promise<void>) | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.walk?.rest);
      document.removeEventListener('pointerdown', this.settle, true);
    });
  }

  /**
   * Takes a step with the pieces picked, or draws the way of a move being worked out on by one. Answers
   * whether the key was for this at all: not with no piece picked that stands on the table, nor for a way the
   * cells of the table do not go.
   */
  press(picked: readonly GameCharacter[], step: KeyStep): boolean {
    const table = TableSelecter.instance.viewTable;
    if (!table || !offersMove(latticeOf(table.gridType), step.move)) return false;
    if (this.planner.isWalking) return true;
    if (this.planner.isPlanning()) return this.drawOn(step);
    const standing = picked.filter((piece) => piece.isVisibleOnTable && standsInPlay(piece));
    if (standing.length < 1) return false;
    const movers = this.moversOf(standing);
    if (movers.length < 1) {
      const why = step.held ? null : this.refusals.ofSeat(standing[0]);
      if (why) this.snackbar.show(why);
      return true;
    }
    if (this.refusals.isStrict()) {
      this.settle();
      if (this.planner.begin(movers[0])) return this.drawOn(step);
      const why = this.refusals.ofRules(movers[0]);
      if (why) {
        if (!step.held) this.snackbar.show(why);
        return true;
      }
    }
    if (step.held && (this.busy || performance.now() - this.steppedAt < HELD_STEP_MS)) return true;
    this.steppedAt = performance.now();
    void this.enqueue(() => this.stepAll(movers, step));
    return true;
  }

  /** Ends the walk going on, if any, as come to rest where the pieces stand, once any step being taken has been. */
  readonly settle = (): void => this.endAs('rested');

  /** Ends the walk for the reader to take it back, with no more steps than the one being taken. */
  private readonly callOff = (): void => {
    this.queued = null;
    this.endAs('calledOff');
  };

  private endAs(ending: KeyWalkEnding): void {
    const { walk } = this;
    if (!walk) return;
    if (walk.ending !== 'calledOff') walk.ending = ending;
    if (!walk.isStepping) this.finish(walk, walk.ending);
  }

  private finish(walk: KeyWalk, ending: KeyWalkEnding): void {
    this.walk = null;
    clearTimeout(walk.rest);
    document.removeEventListener('pointerdown', this.settle, true);
    const came = walk.pieces.filter(
      (piece) => walk.walked.has(piece) && this.objectStore.get(piece.identifier) === piece
    );
    walk.followed.include(() => {
      for (const piece of came) {
        this.ride.dropLeftBehind(piece);
        if (ending === 'rested') this.walks.rest(piece);
      }
      if (ending !== 'rested' || came.length < 1) return;
      this.zones.offerFight(came[0]);
      this.ride.offerStoodOn(came[0]);
    });
    walk.followed.end();
  }

  private drawOn({ bearing, move, held }: KeyStep): boolean {
    if (!this.planner.stretch(bearing, move) && !held) SoundEffect.play(PresetSound.blockPut);
    return true;
  }

  /**
   * The pieces that go as those picked are walked: the mount of one riding in front, the body of a part, and
   * each once. Left out are those this reader may not move, those held in place, standing on a wall, a board
   * or a bench, and those another of them brings along.
   */
  private moversOf(picked: readonly GameCharacter[]): GameCharacter[] {
    const movers = new Set<GameCharacter>();
    for (const piece of picked) {
      const mover = this.ride.moverFor(this.links.bodyOf(piece) ?? piece);
      if (!mover || mover.isLock || !this.ride.mayMove(mover)) continue;
      if (surfaceOf(mover) !== 'floor' || boardSurfaceOf(mover) || benchIdOf(mover) !== '') continue;
      movers.add(mover);
    }
    if (movers.size < 2) return [...movers];
    const bonds = [...movers].map((piece) => this.links.bondOf(piece));
    const brought = new Set([...movers].flatMap((piece) => [...boundBelow(piece.identifier, bonds)]));
    return [...movers].filter((piece) => !brought.has(piece.identifier));
  }

  private async stepAll(movers: readonly GameCharacter[], step: KeyStep): Promise<void> {
    const walk = this.walkOf(movers);
    clearTimeout(walk.rest);
    walk.isStepping = true;
    try {
      const went = await this.stepInRanks(movers, step);
      if (went.length > 0) walk.followed.include(() => this.links.carryBoundAll(went));
      for (const piece of went) walk.walked.add(piece);
      if (!step.held) SoundEffect.play(went.length > 0 ? PresetSound.piecePut : PresetSound.blockPut);
    } finally {
      walk.isStepping = false;
      if (walk.ending) this.finish(walk, walk.ending);
      else walk.rest = setTimeout(this.settle, KEY_WALK_RESTS_MS);
    }
  }

  /**
   * Steps the pieces that way, those in front first, so that each leaves its place to the one behind it. A
   * rank waits for the one before it only where that has not left yet, as while it climbs onto a ledge.
   * Answers those that went.
   */
  private async stepInRanks(movers: readonly GameCharacter[], { bearing, move }: KeyStep): Promise<GameCharacter[]> {
    const went: GameCharacter[] = [];
    const steps: Promise<void>[] = [];
    for (const rank of this.ranksToward(movers, bearing, move)) {
      const leaving = rank.map((piece) => {
        const { x, y } = piece.location;
        const step = this.walks.step(piece, bearing, move, false).then((walked) => {
          if (walked) went.push(piece);
        });
        steps.push(step);
        return piece.location.x !== x || piece.location.y !== y ? null : step;
      });
      await Promise.all(leaving);
    }
    await Promise.all(steps);
    return went;
  }

  /** The pieces in ranks across the way they are to go, the foremost first. */
  private ranksToward(movers: readonly GameCharacter[], bearing: number, move: FirstPersonMove): GameCharacter[][] {
    const table = TableSelecter.instance.viewTable;
    if (!table || movers.length < 2) return [[...movers]];
    const lattice = latticeOf(table.gridType);
    const way = headingVector(rotateOfFacing(lattice, directionOf(lattice, bearing, move) ?? 0));
    const ranks = new Map<number, GameCharacter[]>();
    for (const piece of movers) {
      const half = (Math.max(1, piece.size) * table.gridSize) / 2;
      const along = (piece.location.x + half) * way.x + (piece.location.y + half) * way.y;
      const rank = Math.round(along / (table.gridSize / 2));
      ranks.set(rank, [...(ranks.get(rank) ?? []), piece]);
    }
    return [...ranks].sort(([a], [b]) => b - a).map(([, pieces]) => pieces);
  }

  /** The walk these pieces are on, begun now where they are on none, which ends any other. */
  private walkOf(movers: readonly GameCharacter[]): KeyWalk {
    const { walk } = this;
    if (walk && walk.pieces.length === movers.length && movers.every((piece) => walk.pieces.includes(piece))) {
      return walk;
    }
    this.settle();
    const begun: KeyWalk = {
      pieces: [...movers],
      followed: this.history.follow(movers, this.callOff),
      walked: new Set<GameCharacter>(),
      rest: undefined,
      isStepping: false,
      ending: null,
    };
    begun.followed.include(() => movers.forEach((piece) => piece.toTopmost()));
    this.walk = begun;
    document.addEventListener('pointerdown', this.settle, true);
    return begun;
  }

  private async enqueue(step: () => Promise<void>): Promise<void> {
    if (this.busy) {
      this.queued = step;
      return;
    }
    this.busy = true;
    try {
      await step();
    } finally {
      this.busy = false;
      const next = this.queued;
      this.queued = null;
      if (next) void this.enqueue(next);
    }
  }
}

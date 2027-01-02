import { DOCUMENT } from '@angular/common';
import { DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import {
  type TransientPlacement,
  TransientPlacementService,
} from '@axe/application/tabletop/transient-placement.service';
import { MotionService } from '@axe/application/ui/motion.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PieceGlide } from '@axe/domain/tabletop/move/piece-glide';
import { boardSurfaceOf, surfaceOf } from '@axe/domain/tabletop/tabletop-object';

/**
 * How far a piece may be moved at once and still be shown to go there, in cells: a step to a cell beside it, a corner's
 * included.
 */
const MOST_CELLS = 1.6;

/** Where a piece was last told to stand: the face, as a location names it, and the place on it, in table pixels. */
interface Stood {
  readonly kept: string;
  readonly surface: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * Shows the characters going from cell to cell as they walk, where their objects stand on one and then on the next: those
 * this seat walks, those that walk by themselves and those another seat moves alike. Only what is drawn goes by it. Where a
 * piece stands for the rules, for the sight and for the other seats is its object's place from the first.
 *
 * A piece a hand here holds follows the hand, and one put somewhere further off than the next cell, or on another face, is
 * there at once, as everything is for a reader who asks for less motion.
 */
@Injectable({ providedIn: 'root' })
export class PieceGlideService {
  private readonly store = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly tabletop = inject(TabletopService);
  private readonly transient = inject(TransientPlacementService);
  private readonly motion = inject(MotionService);
  private readonly document = inject(DOCUMENT);
  private readonly stood = new Map<string, Stood>();
  private readonly held = new Set<string>();
  private readonly going = new Map<string, { readonly glide: PieceGlide; readonly surface: string }>();
  private readonly shown = signal<ReadonlyMap<string, TransientPlacement>>(new Map());
  private frame: number | null = null;
  private since = 0;

  /** Where each piece on its way is shown now, by its identifier. */
  readonly placed = this.shown.asReadonly();

  constructor() {
    const destroyRef = inject(DestroyRef);
    effect(() => {
      this.objectChange.collectionOf(GameCharacter.aliasName)();
      untracked(() => this.noteNew());
    });
    effect(() => {
      const placed = this.transient.placed();
      untracked(() => this.noteHeld(placed));
    });
    this.objectChange.onObjectChangedForSingleAlias(
      GameCharacter.aliasName,
      ({ identifier }) => this.note(identifier),
      destroyRef
    );
    destroyRef.onDestroy(() => {
      if (this.frame !== null) cancelAnimationFrame(this.frame);
    });
  }

  /** Takes in where the pieces not known yet stand, and forgets those there are no more. */
  private noteNew(): void {
    const pieces = this.store.getObjects<GameCharacter>(GameCharacter);
    const known = new Set(pieces.map(({ identifier }) => identifier));
    for (const piece of pieces) if (!this.stood.has(piece.identifier)) this.stood.set(piece.identifier, standOf(piece));
    for (const identifier of this.stood.keys()) if (!known.has(identifier)) this.forget(identifier);
  }

  /**
   * Takes in which pieces a hand here holds. One let go stands where its object does from then on, which is told of a moment
   * later than the hand lets go of it: it is not to be shown going there from where it was last told to stand.
   */
  private noteHeld(placed: ReadonlyMap<string, TransientPlacement>): void {
    for (const identifier of this.held) {
      if (placed.has(identifier)) continue;
      this.held.delete(identifier);
      const piece = this.store.get(identifier);
      if (piece instanceof GameCharacter) this.stood.set(identifier, standOf(piece));
    }
    for (const identifier of placed.keys()) this.held.add(identifier);
  }

  private forget(identifier: string): void {
    this.stood.delete(identifier);
    this.going.delete(identifier);
  }

  /** Has a piece whose object changed be shown to go to where that stands now, where it has come to stand a step away. */
  private note(identifier: string): void {
    const piece = this.store.get(identifier);
    if (!(piece instanceof GameCharacter)) return this.forget(identifier);
    const was = this.stood.get(identifier);
    const now = standOf(piece);
    this.stood.set(identifier, now);
    if (was && was.x === now.x && was.y === now.y && was.z === now.z && was.surface === now.surface) return;
    if (!was || !this.isStep(identifier, was, now)) {
      if (this.going.delete(identifier)) this.show();
      return;
    }
    const going = this.going.get(identifier) ?? {
      glide: new PieceGlide(was, untracked(this.tabletop.gridSize)),
      surface: now.surface,
    };
    this.going.set(identifier, going);
    going.glide.goTo({ x: now.x, y: now.y, z: now.z }, performance.now());
    this.show();
    this.goSoon();
  }

  private isStep(identifier: string, was: Stood, now: Stood): boolean {
    if (!untracked(this.motion.enabled) || this.document.hidden) return false;
    if (this.held.has(identifier) || this.transient.placementOf(identifier)) return false;
    if (was.kept !== now.kept || was.surface !== now.surface) return false;
    return Math.hypot(now.x - was.x, now.y - was.y) <= MOST_CELLS * untracked(this.tabletop.gridSize);
  }

  private goSoon(): void {
    if (this.frame !== null) return;
    this.since = performance.now();
    this.frame = requestAnimationFrame((time) => this.goOn(time));
  }

  private goOn(time: number): void {
    this.frame = null;
    const took = Math.max(0, time - this.since);
    this.since = time;
    for (const [identifier, { glide }] of this.going) {
      glide.goOn(took);
      if (glide.isThere || this.transient.placementOf(identifier)) this.going.delete(identifier);
    }
    this.show();
    if (this.going.size > 0) this.frame = requestAnimationFrame((next) => this.goOn(next));
  }

  private show(): void {
    this.shown.set(
      new Map([...this.going].map(([identifier, { glide, surface }]) => [identifier, { surface, ...glide.at }]))
    );
  }
}

function standOf(piece: GameCharacter): Stood {
  const { name, x, y } = piece.location;
  return { kept: name, surface: boardSurfaceOf(piece) || surfaceOf(piece), x, y, z: piece.posZ };
}

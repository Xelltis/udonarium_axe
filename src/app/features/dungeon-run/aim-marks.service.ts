import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { aimTaken$ } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { targetArrowGeometry } from '@axe/domain/card/target-arrow';
import { GameCharacter } from '@axe/domain/character/game-character';
import { pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import { arrowMarksOf } from '@axe/ui/tabletop/arrow-marks';
import { type FloorMark, type FloorMarkLayer, floorMarkLayersOf, layFloorMarks } from '@axe/ui/tabletop/floor-marks';

const FOE_COLOUR = 'rgba(255, 86, 72, 0.9)';
const HERO_COLOUR = 'rgba(126, 211, 255, 0.95)';
/** How far over the ground the marks of an aim lie, clear of those that lie on it all the time. */
const LIFT = 5;
/** How far from the middle of a piece the ring about it runs, as a share of how far the piece itself reaches. */
const RING_AT = 1.24;
const RING_PX = 5;

/** An aim being shown: who takes it, at whom, and what tells it from every other. */
interface Aim {
  readonly key: number;
  readonly by: GameCharacter;
  readonly at: readonly GameCharacter[];
}

/**
 * Who takes aim at whom in a fight, shown on the floor for as long as the aim lasts: an arrow from the
 * one to each of the others with a ring about it, red from a foe and blue from one of the party. Either
 * end this reader is not to know of is left out, with the arrow to it.
 */
@Injectable({ providedIn: 'root' })
export class AimMarksService {
  private readonly store = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly places = inject(PiecePlaceService);
  private readonly tabletop = inject(TabletopService);
  private readonly vision = inject(VisionService);

  private readonly aims = signal<readonly Aim[]>([]);
  private readonly ends = new Set<ReturnType<typeof setTimeout>>();
  private lastKey = 0;

  private readonly layers = computed<readonly FloorMarkLayer[]>(() =>
    floorMarkLayersOf(this.aims().flatMap((aim) => this.marksOf(aim)))
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    aimTaken$.subscribe(({ by, at, ms }) => this.take(by, at, ms), destroyRef);
    destroyRef.onDestroy(() => this.ends.forEach(clearTimeout));
    layFloorMarks('aims', this.layers);
  }

  private take(by: string, at: readonly string[], ms: number): void {
    const from = this.pieceOf(by);
    const to = at.flatMap((one) => this.pieceOf(one) ?? []);
    if (!from || to.length < 1) return;
    const aim = { key: ++this.lastKey, by: from, at: to };
    this.aims.update((aims) => [...aims, aim]);
    const end = setTimeout(() => {
      this.ends.delete(end);
      this.aims.update((aims) => aims.filter(({ key }) => key !== aim.key));
    }, ms);
    this.ends.add(end);
  }

  private marksOf({ by, at }: Aim): FloorMarkLayer[] {
    this.objectChange.versionOf(by.identifier)();
    if (!this.vision.mayBeListed(by)) return [];
    const colour = by.isNpc ? FOE_COLOUR : HERO_COLOUR;
    const from = this.places.standingCentreOf(by);
    return at.flatMap((piece) => {
      this.objectChange.versionOf(piece.identifier)();
      if (piece === by || !this.vision.mayBeListed(piece)) return [];
      const to = this.places.standingCentreOf(piece);
      const r = pieceCentreOffsetPx(piece, this.tabletop.gridSize()) * RING_AT;
      const ring: FloorMark = { kind: 'circle', x: to.x, y: to.y, r, stroke: { colour, widthPx: RING_PX } };
      const about: FloorMarkLayer = { heightPx: to.z + LIFT, marks: [ring] };
      const arrow = targetArrowGeometry(from, to);
      const length = (arrow?.length ?? 0) - r;
      if (!arrow || length <= r) return [about];
      return [about, { heightPx: Math.max(from.z, to.z) + LIFT, marks: arrowMarksOf({ ...arrow, length }, colour) }];
    });
  }

  private pieceOf(identifier: string): GameCharacter | null {
    const piece = this.store.get(identifier);
    return piece instanceof GameCharacter && piece.location.name === 'table' ? piece : null;
  }
}

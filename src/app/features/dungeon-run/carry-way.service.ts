import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import type { WalkPlan, WalkStop } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureWardenService } from '@axe/application/adventure/adventure-warden.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { cellOf } from '@axe/domain/adventure/run-board';
import type { HandSpot } from '@axe/features/dungeon-run/hand-press.service';
import { levelsOn, unwalkedLayer, WAY_COLOUR, WAY_DARING, wayLayersOf } from '@axe/features/dungeon-run/way-marks';
import { type FloorMarkLayer, floorMarkLayersOf, layFloorMarks } from '@axe/ui/tabletop/floor-marks';

/** What is told beside the pointer of what putting the piece carried down would come to. */
export interface CarryTip {
  readonly spot: HandSpot;
  readonly title: string;
  readonly lines: readonly string[];
  readonly warning: string;
}

/** What is said of each thing that ends a walk short, as the line under how far it goes. */
const STOP_SAID: Readonly<Record<WalkStop, string>> = {
  held: 'feature.dungeonRun.carry.held',
  snare: 'feature.dungeonRun.carry.snare',
  filth: 'feature.dungeonRun.carry.filth',
  door: 'feature.dungeonRun.carry.door',
  unseen: 'feature.dungeonRun.carry.unseen',
  noticed: 'feature.dungeonRun.carry.noticed',
  crowded: 'feature.dungeonRun.carry.crowded',
  noWay: 'feature.dungeonRun.noWay',
};

/**
 * What putting one of the party down would come to, shown while a hand carries it with no fight on, before
 * it is let go: the way the lookout would walk it from where it was taken up, as far as it would go, with
 * what ends it there beside the pointer, and the rest of the way to where it is held broken off.
 *
 * Only what the party knows of tells: the foes it sees, the traps it knows of, the floor it is shown and the
 * doors on it. Past where the walk would end, a straight line runs to the cell the piece is held over rather
 * than a way through what the party has not seen.
 */
@Injectable()
export class CarryWayService {
  private readonly warden = inject(AdventureWardenService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly t = inject(TRANSLATE_FN);

  private readonly where = signal<HandSpot | null>(null);

  /** The cell the piece carried is held over, and what putting it down there would come to; null for none. */
  private readonly foreseen = computed<{ readonly to: number; readonly plan: WalkPlan } | null>(() => {
    const carry = this.warden.carry();
    if (!carry?.foresee) return null;
    this.objectChange.versionOf(carry.piece.identifier)();
    const to = cellOf(carry.piece, carry.board.grid);
    const plan = carry.foresee(to);
    return plan && { to, plan };
  });

  /** How high whoever walks over each cell of the table stands there, from where the piece carried was taken up. */
  private readonly levels = computed(() => {
    const carry = this.warden.carry();
    return carry && levelsOn(carry.board.table.terrains, carry.board.grid, carry.posZ);
  });

  private readonly marks = computed<readonly FloorMarkLayer[]>(() => {
    const carry = this.warden.carry();
    const seen = this.foreseen();
    const levels = this.levels();
    if (!carry || !seen || !levels) return [];
    const { grid } = carry.board;
    const { to, plan } = seen;
    const walked = plan.steps > 0 ? plan.way.slice(0, plan.steps + 1) : [carry.from];
    const end = walked[walked.length - 1];
    const layers = wayLayersOf(grid, walked, levels, plan.isNoticed ? WAY_DARING : WAY_COLOUR);
    if (end !== to) layers.push(unwalkedLayer(grid, end, to, levels));
    return floorMarkLayersOf(layers);
  });

  /** What is told beside the pointer of what putting the piece carried down where it is held would come to. */
  readonly tip = computed<CarryTip | null>(() => {
    const spot = this.where();
    const seen = this.foreseen();
    if (!spot || !seen) return null;
    const { steps, stop, isNoticed } = seen.plan;
    const isOff = stop === 'noWay' || stop === 'held';
    const title = isOff
      ? this.t(STOP_SAID[stop])
      : steps > 0
        ? this.t('feature.dungeonRun.hand.walks', { cells: steps })
        : this.t('feature.dungeonRun.carry.staysPut');
    const lines = stop && !isOff && stop !== 'noticed' ? [this.t(STOP_SAID[stop])] : [];
    const warning =
      stop === 'noticed' ? this.t(STOP_SAID.noticed) : isNoticed ? this.t('feature.dungeonRun.carry.seenBy') : '';
    return { spot, title, lines, warning };
  });

  constructor() {
    layFloorMarks('carry-way', this.marks);
    effect(() => {
      if (!this.warden.carry()) this.where.set(null);
    });
    let from: { readonly x: number; readonly y: number } | undefined;
    const setOut = ({ clientX: x, clientY: y }: PointerEvent): void => void (from = { x, y });
    const follow = (event: PointerEvent): void => {
      if (!this.warden.carry()?.foresee) return;
      const { clientX: x, clientY: y } = event;
      this.where.set({ x, y, isFinger: event.pointerType === 'touch', isPressed: false, from });
    };
    document.addEventListener('pointerdown', setOut, true);
    document.addEventListener('pointermove', follow, true);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('pointerdown', setOut, true);
      document.removeEventListener('pointermove', follow, true);
    });
  }
}

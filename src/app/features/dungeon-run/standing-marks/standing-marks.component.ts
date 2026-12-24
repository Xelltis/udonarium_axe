import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { StandingSeenService } from '@axe/application/adventure/standing-seen.service';
import { GroundService } from '@axe/application/tabletop/ground.service';
import { SpellWallsService } from '@axe/application/tabletop/spell-walls.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { isElementNode } from '@axe/core/util/dom-node';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import { ROUNDS_WITHOUT_END } from '@axe/domain/rules5e/rules-data';
import type { SpellSeen } from '@axe/domain/rules5e/standing-looks';
import { drawnScaleAt, pageOfTablePoint } from '@axe/domain/tabletop/camera/table-camera';
import { cellCenterOf, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { raisedWalls } from '@axe/features/dungeon-run/standing-marks/raised-walls';
import { standingLayers } from '@axe/features/dungeon-run/standing-marks/standing-floors';
import { SLOP_PX, TABLE_LAYER } from '@axe/features/dungeon-run/table-press';
import { type Levels, levelsOn } from '@axe/features/dungeon-run/way-marks';
import { type FloorMarkLayer, layFloorMarks } from '@axe/ui/tabletop/floor-marks';
import { HUD_CONTROLS } from '@axe/ui/tabletop/hud-controls';
import { Z_TABLE_BANDS } from '@axe/ui/z-layers';
import { TranslocoService } from '@jsverse/transloco';

/**
 * How many of these have been made, for what each lays on the table to be told apart as one takes over from another.
 */
let made = 0;

/** The most spells told of at one point. */
const MOST_TOLD = 3;

/** How wide what is told of a spell may be, and how far it keeps from the pointer and from the edge, in pixels. */
const TIP_WIDTH_PX = 220;
const TIP_AWAY_PX = 14;
const FINGER_AWAY_PX = 34;
const TIP_GAP_PX = 8;

/** Where on the page something is pointed at, and what of the spells there: each by its name, with the cell of it. */
interface Pointed {
  readonly x: number;
  readonly y: number;
  readonly isFinger: boolean;
  readonly at: readonly { readonly id: string; readonly cell: number }[];
}

/** What is told of a spell that is pointed at. */
interface Told {
  readonly id: string;
  readonly name: string;
  readonly lines: readonly string[];
}

/**
 * What the spells still going on have left on the table, for every seat: the walls standing on it, the ground they
 * colour and the pictures of what of them hangs somewhere, and what each is, whose, how long it lasts and what of it
 * is left to break, once the mouse is over it or a finger has pressed it. Nothing of it is on the table itself, and it
 * lets every press through to that.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'standing-marks',
  templateUrl: './standing-marks.component.html',
  host: { class: 'contents' },
})
export class StandingMarksComponent {
  private readonly standing = inject(StandingSeenService);
  private readonly walls = inject(SpellWallsService);
  private readonly ground = inject(GroundService);
  private readonly camera = inject(TableCameraService);
  private readonly pick = inject(TablePickService);
  private readonly dock = inject(PanelDockService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = toSignal(this.transloco.langChanges$, { initialValue: this.transloco.getActiveLang() });

  /** The name what it lays on the table goes by, among whatever else is laid there. */
  private readonly layer = `standing-${made++}`;
  protected readonly zIndex = Z_TABLE_BANDS;
  protected readonly width = TIP_WIDTH_PX;

  /** How high the ground whoever cast each spell walks on stands at a cell, by who that is. */
  private readonly levels = computed<(from: string) => Levels>(() => {
    const seen = this.standing.seen();
    const known = new Map<string, Levels>();
    return (from) => {
      let levels = known.get(from);
      if (!levels && seen) known.set(from, (levels = levelsOn(seen.table.terrains, seen.grid, seen.heightOf(from))));
      return levels ?? (() => 0);
    };
  });

  private readonly layers = computed<readonly FloorMarkLayer[]>(() => {
    const seen = this.standing.seen();
    const levels = this.levels();
    return seen ? seen.spells.flatMap((one) => standingLayers(seen.grid, [one], levels(one.from))) : [];
  });

  private readonly raised = computed(() => {
    const seen = this.standing.seen();
    if (!seen) return [];
    this.ground.surface();
    const levels = this.levels();
    return seen.spells.flatMap(({ id, from, walls }) =>
      walls.flatMap((wall, nth) =>
        wall.built ? [] : raisedWalls(`${id}/${nth}`, seen.grid, wall, this.footOf(levels(from)))
      )
    );
  });

  private readonly pointed = signal<Pointed | null>(null);

  protected readonly told = computed<readonly Told[]>(() => {
    const pointed = this.pointed();
    const spells = this.standing.seen()?.spells ?? [];
    return (pointed?.at ?? []).flatMap(({ id, cell }) => {
      const one = spells.find((other) => other.id === id);
      return one ? [this.tell(one, cell)] : [];
    });
  });

  /** Where what is told stands: over the pointer and to the left of it, or under a finger, on the table's own part. */
  protected readonly place = computed(() => {
    const pointed = this.pointed();
    if (!pointed) return null;
    const { x, y, isFinger } = pointed;
    const range = this.dock.tableRange();
    const wanted = isFinger ? x - TIP_WIDTH_PX / 2 : x - TIP_WIDTH_PX - TIP_AWAY_PX;
    const left = Math.max(range.left + TIP_GAP_PX, Math.min(wanted, range.right - TIP_WIDTH_PX - TIP_GAP_PX));
    return isFinger
      ? { left, top: Math.min(y + FINGER_AWAY_PX, range.bottom - TIP_GAP_PX), bottom: undefined }
      : { left, top: undefined, bottom: innerHeight - Math.max(range.top + TIP_GAP_PX, y - TIP_AWAY_PX) };
  });

  private frame: number | null = null;
  private passed: PointerEvent | null = null;
  private down: { readonly x: number; readonly y: number } | null = null;

  constructor() {
    layFloorMarks(this.layer, this.layers);
    effect(() => this.walls.stand(this.layer, this.raised()));
    const listeners: readonly [string, (event: never) => void][] = [
      ['pointermove', this.onPointerMove],
      ['pointerdown', this.onPointerDown],
      ['pointerup', this.onPointerUp],
    ];
    for (const [type, listener] of listeners) document.addEventListener(type, listener as EventListener, true);
    inject(DestroyRef).onDestroy(() => {
      this.walls.stand(this.layer, []);
      for (const [type, listener] of listeners) document.removeEventListener(type, listener as EventListener, true);
      if (this.frame !== null) cancelAnimationFrame(this.frame);
    });
  }

  /** How high the floor stands at the middle of a cell, with the ground under it raised. */
  private footOf(levels: Levels): (cell: number) => number {
    const grid = this.standing.seen()!.grid;
    return (cell) => {
      const { x, y } = cellCenterOf(grid, cell);
      return levels(cell) + this.ground.heightPxAt(x, y);
    };
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (event.pointerType === 'touch') return;
    if (!this.standing.seen()) {
      if (this.pointed()) this.pointed.set(null);
      return;
    }
    this.passed = event;
    this.frame ??= requestAnimationFrame(() => {
      this.frame = null;
      const { passed } = this;
      if (passed) this.point(passed.clientX, passed.clientY, passed.target, false);
    });
  };

  private readonly onPointerDown = ({ pointerType, clientX, clientY }: PointerEvent): void => {
    if (pointerType !== 'touch') return;
    this.pointed.set(null);
    this.down = { x: clientX, y: clientY };
  };

  private readonly onPointerUp = ({ pointerType, clientX, clientY, target }: PointerEvent): void => {
    const { down } = this;
    this.down = null;
    if (pointerType !== 'touch' || !down || !this.standing.seen()) return;
    if (Math.hypot(clientX - down.x, clientY - down.y) <= SLOP_PX) this.point(clientX, clientY, target, true);
  };

  /** Points at whatever of the spells is under a point of the page, where the table itself is under it. */
  private point(x: number, y: number, on: EventTarget | null, isFinger: boolean): void {
    const isTable = isElementNode(on) && on.closest(TABLE_LAYER) !== null && !on.closest(HUD_CONTROLS);
    const at = isTable ? this.spellsAt(x, y) : [];
    if (at.length > 0) this.pointed.set({ x, y, isFinger, at });
    else if (this.pointed()) this.pointed.set(null);
  }

  /**
   * The spells anything of is under a point of the page, those whose wall is seen there first, each with the cell of
   * it.
   */
  private spellsAt(clientX: number, clientY: number): Pointed['at'] {
    const seen = this.standing.seen();
    if (!seen) return [];
    const { x, y } = this.pick.landingAt(clientX, clientY);
    const cell = cellIndexAt(seen.grid, x, y);
    const walled = seen.spells.flatMap((one) => {
      const at = this.wallAt(one, clientX, clientY);
      return at === null ? [] : [{ id: one.id, cell: at }];
    });
    const lying = seen.spells
      .filter(({ id, cells }) => cells.includes(cell) && !walled.some((one) => one.id === id))
      .map(({ id }) => ({ id, cell }));
    return [...walled, ...lying].slice(0, MOST_TOLD);
  }

  /**
   * The cell of the wall of a spell whose stretch of it, from its foot to its top, is seen under a point of the page.
   */
  private wallAt({ from, walls }: SpellSeen, clientX: number, clientY: number): number | null {
    const seen = this.standing.seen();
    const scene = this.camera.sceneMatrix();
    if (!seen || !scene || walls.length < 1) return null;
    const { grid } = seen;
    const footOf = this.footOf(this.levels()(from));
    let best: { cell: number; depth: number } | null = null;
    for (const { on, feet, up = 0 } of walls) {
      for (const cell of on) {
        const { x, y } = cellCenterOf(grid, cell);
        const foot = footOf(cell) + (up / FEET_A_CELL) * grid.sizePx;
        const depth = drawnScaleAt(scene, x, y, foot);
        if (depth <= 0 || (best && best.depth >= depth)) continue;
        const low = pageOfTablePoint(scene, x, y, foot);
        const high = pageOfTablePoint(scene, x, y, foot + (feet / FEET_A_CELL) * grid.sizePx);
        if (distanceTo({ x: clientX, y: clientY }, low, high) <= (depth * grid.sizePx) / 2) best = { cell, depth };
      }
    }
    return best?.cell ?? null;
  }

  private tell({ id, spell, from, turns, passes, breaks }: SpellSeen, cell: number): Told {
    const seen = this.standing.seen()!;
    if (passes) return { id, name: this.say('unknown'), lines: [] };
    const who = seen.nameOf(from);
    const whole = breaks.find(({ cells }) => cells.includes(cell));
    return {
      id,
      name: seen.words.spell(spell),
      lines: [
        ...(who ? [this.say('by', { who })] : []),
        turns >= ROUNDS_WITHOUT_END / 2 ? this.say('lasting') : this.say('rounds', { count: turns }),
        ...(whole ? [this.say('hp', { hp: whole.hp, most: whole.most })] : []),
      ],
    };
  }

  private say(key: string, params: Record<string, string | number> = {}): string {
    return this.transloco.translate(`feature.dungeonRun.standing.${key}`, params, this.language());
  }
}

/** How far a point of the page is from a line between two others, in pixels. */
function distanceTo(
  at: { readonly x: number; readonly y: number },
  a: { readonly x: number; readonly y: number },
  b: { readonly x: number; readonly y: number }
): number {
  const [across, down] = [b.x - a.x, b.y - a.y];
  const length = across * across + down * down;
  const share = length > 0 ? Math.max(0, Math.min(1, ((at.x - a.x) * across + (at.y - a.y) * down) / length)) : 0;
  return Math.hypot(at.x - (a.x + across * share), at.y - (a.y + down * share));
}

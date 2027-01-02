import { computed, inject, Injectable, signal } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { clamp } from '@axe/core/util/clamp';
import { doorInHand } from '@axe/domain/map-editor/doors';
import {
  cellsApart,
  gardensAmong,
  groundOfGarden,
  haveGroundFollow,
  isGardenAsLaid,
  layersNow,
  layGardenFloor,
  liftGardenFloor,
  putLayersBack,
  wholeStep,
} from '@axe/domain/map-editor/garden-floor';
import {
  cellsOfGarden,
  frontOf,
  GARDEN_KINDS,
  type GardenKind,
  type GardenLaid,
  gardenLaid,
  gardenMovedTo,
  gardenOf,
  type GardenPlan,
  isInGarden,
  isRoomForGarden,
  type Thickness,
} from '@axe/domain/map-editor/garden-making';
import { BUILT_FACES } from '@axe/domain/map-editor/ground-shapes';
import { boxBetween, builtOn, type CellBox } from '@axe/domain/map-editor/rooms';
import { type MapLayer, newId } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { DUNGEON_PROP_ASSET_URLS } from '@axe/domain/media/texture-catalog';
import { type Side } from '@axe/domain/tabletop/cell-steps';
import {
  cellCenterOf,
  type CellGrid,
  cellGridOf,
  cellIndexAt,
  nearestCellIndexAt,
} from '@axe/domain/tabletop/fog/cell-grid';
import { FLOOR_FACES, GROUND_TREADS_PER_CELL } from '@axe/domain/tabletop/ground/ground-treads';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { placeableModelLabelKey } from '@axe/domain/tabletop/placeable-models';
import { MapEditorRooms } from '@axe/features/map-editor/editor/map-editor-rooms';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';

/** What came of a garden drawn: it was laid, there was no room for one, or nothing was begun. */
export type GardenEnd = 'done' | 'tooSmall' | null;

/** What a hand with the tool for gardens is about: one being drawn from a cell, or one taken hold of to be moved. */
type Hold =
  | { readonly kind: 'draw'; readonly from: number }
  | {
      readonly kind: 'move';
      readonly from: MapSpot;
      readonly plan: GardenPlan;
      readonly group: string;
      /** What stood on the map and what it was laid with as the garden was taken hold of, for both to be put back. */
      readonly things: readonly SceneThing[];
      readonly layers: readonly MapLayer[];
      /** Whether the garden lies as it was laid out; not told until it is moved. */
      isAsLaid?: boolean;
      cols: number;
      rows: number;
    };

/** The sides in the order a garden is turned round by. */
const ROUND: readonly Side[] = ['s', 'w', 'n', 'e'];

/**
 * The gardens of the map: one is laid out by drawing the ground it is to take, picked by a press on it, and laid out
 * anew, turned to be seen from another side, made one of another kind, moved or taken away.
 *
 * What a garden was laid out by is told by the group its things are of, so that it may be taken up again after the map
 * was put away and opened. It is laid by the editor's own panel, whose map it works on.
 */
@Injectable()
export class MapEditorGardens {
  private readonly state = inject(MapEditorState);
  private readonly dungeonBuild = inject(DungeonBuildService);
  private readonly rooms = inject(MapEditorRooms);
  private readonly t = inject(TRANSLATE_FN);

  /** The kind the next garden is laid out as. */
  readonly kind = signal<GardenKind>(GARDEN_KINDS[0]);
  /** How thickly the next jungle grows. */
  private readonly thickness = signal<Thickness>(2);
  /** The group of the garden picked; null for none. */
  private readonly picked = signal<string | null>(null);
  private hold: Hold | null = null;
  /** The ground being drawn, corner to corner; null for none. */
  readonly draft = signal<CellBox | null>(null);
  readonly isDraftTooSmall = computed(() => {
    const draft = this.draft();
    return draft !== null && !this.planFor(draft);
  });

  readonly grid = computed<CellGrid>(() => {
    this.state.sceneTick();
    const { cols, rows, cellPx, gridType } = this.state.current;
    return cellGridOf(cols, rows, cellPx, gridType);
  });

  /** The gate of a garden walked through, its picture held in the room from now on. */
  private readonly gate = computed(() =>
    doorInHand(
      'door_wicket',
      this.t('feature.tabletop.dungeonGenerator.doorKind.door_wicket'),
      this.dungeonBuild.registerAsset(DUNGEON_PROP_ASSET_URLS.door_wicket)
    )
  );

  /** The gardens of the map by their groups, each as it was laid out. */
  private readonly laid = computed<ReadonlyMap<string, GardenPlan>>(() => {
    this.state.sceneTick();
    return gardensAmong(this.state.current.things ?? []);
  });
  /** The garden picked, as it was laid out; null for none, or once nothing of it is left. */
  readonly garden = computed<GardenPlan | null>(() => this.laid().get(this.picked() ?? '') ?? null);
  /**
   * Whether the garden picked is held in place, as the things of it are: it is neither moved nor changed nor taken away
   * until it is let go.
   */
  readonly isHeld = computed(() => {
    this.state.sceneTick();
    const group = this.picked();
    return group !== null && (this.state.current.things ?? []).some((one) => one.pinned && one.group === group);
  });
  /** Whether a garden is picked that a hand may move. */
  readonly mayMove = computed(() => this.garden() !== null && !this.isHeld());
  /** The cells of the garden picked. */
  readonly cells = computed<ReadonlySet<number> | null>(() => {
    const garden = this.garden();
    return garden && cellsOfGarden(garden, this.grid());
  });

  /** How a garden of the kind in hand would lie on a stretch of ground; null where there is no room for one. */
  private planFor(box: CellBox, kind = this.kind()): GardenPlan | null {
    const grid = this.grid();
    const front = frontOf(box, kind, this.builtWithout(null), grid);
    if (!isRoomForGarden(box, kind, front)) return null;
    return { kind, front, box, seed: 1, ...(kind === 'jungle' ? { thickness: this.thickness() } : {}) };
  }

  private builtWithout(group: string | null) {
    const things = (this.state.current.things ?? []).filter((thing) => group === null || thing.group !== group);
    return builtOn(things, this.grid());
  }

  /** The garden a point of the map lies in, the last laid where there are several. */
  private gardenAt(at: MapSpot): string | null {
    const cell = this.cellAt(at);
    if (cell < 0) return null;
    const over = [...this.laid()].filter(([, plan]) => isInGarden(plan, cell, this.grid()));
    return over.at(-1)?.[0] ?? null;
  }

  private cellAt({ x, y }: MapSpot): number {
    const grid = this.grid();
    return cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx);
  }

  /** Takes a kind up to lay the next garden out as, with none picked for it to be taken as changing. */
  takeKind(kind: GardenKind): void {
    this.kind.set(kind);
    this.unpick();
  }

  /** How thickly the jungle picked grows, or the next one would. */
  readonly thicknessNow = computed(() => this.garden()?.thickness ?? this.thickness());

  /** Has the next jungle grow so thickly, and the one picked, if it is one, the same from now on. */
  takeThickness(thickness: Thickness): void {
    this.thickness.set(thickness);
    if (this.garden()?.kind === 'jungle') this.change((plan) => ({ ...plan, thickness }));
  }

  unpick(): void {
    this.picked.set(null);
  }

  /** Lets the garden picked go that was held in place. */
  letGo(): void {
    const group = this.picked();
    this.state.applyCommitted((scene) => {
      scene.things = (scene.things ?? []).map((thing) => {
        if (thing.group !== group || !thing.pinned) return thing;
        const { pinned: _pinned, ...loose } = thing;
        return loose;
      });
    });
  }

  /**
   * Begins what a press at a point asks for: picks the garden there, and takes hold of it where it is not held in
   * place, or starts one.
   */
  down(at: MapSpot, isNew = false): void {
    const group = isNew ? null : this.gardenAt(at);
    const cell = this.cellAt(at);
    this.picked.set(group);
    if (this.isHeld()) this.hold = null;
    else if (group) {
      const plan = this.laid().get(group)!;
      const [things, layers] = [this.state.current.things ?? [], layersNow(this.state.current)];
      this.hold = { kind: 'move', from: at, plan, group, things, layers, cols: 0, rows: 0 };
    } else this.hold = cell < 0 ? null : { kind: 'draw', from: cell };
  }

  /** Goes on with what was begun, as the hand comes to a point; answers whether anything was. */
  move(at: MapSpot): boolean {
    const { hold } = this;
    if (!hold) return false;
    if (hold.kind === 'move') this.moveTo(hold, at.x - hold.from.x, at.y - hold.from.y);
    else {
      const grid = this.grid();
      const cell = nearestCellIndexAt(grid, at.x * grid.sizePx, at.y * grid.sizePx);
      this.draft.set(cell === hold.from ? null : boxBetween(grid, hold.from, cell));
    }
    return true;
  }

  /** Ends what was begun: lays the garden drawn out, or leaves the one moved where it is. */
  up(): GardenEnd {
    const { hold } = this;
    const draft = this.draft();
    this.hold = null;
    this.draft.set(null);
    if (!hold) return null;
    if (hold.kind === 'move') {
      if (hold.cols !== 0 || hold.rows !== 0) this.state.endGesture();
      return 'done';
    }
    if (!draft) return 'done';
    const plan = this.planFor(draft);
    if (!plan) return 'tooSmall';
    this.lay({ ...plan, seed: seedNow() }, null);
    this.rooms.lookOnto(cellsOfGarden(plan, this.grid()));
    this.state.endGesture();
    return 'done';
  }

  /** Calls off what was begun, the map as it was before it; answers whether there was anything begun or picked. */
  callOff(): boolean {
    const { hold } = this;
    const had = hold !== null || this.garden() !== null;
    this.hold = null;
    this.draft.set(null);
    if (hold?.kind === 'move' && (hold.cols !== 0 || hold.rows !== 0)) this.putBack(hold);
    this.unpick();
    return had;
  }

  private moveTo(hold: Hold & { kind: 'move' }, dx: number, dy: number): void {
    const { across, down } = cellsApart(this.grid());
    const { cols, rows } = this.stepWithin(hold.plan.box, Math.round(dx / across), Math.round(dy / down));
    if (cols === hold.cols && rows === hold.rows) return;
    hold.isAsLaid ??= this.isAsLaid(hold.plan, hold.group);
    this.putBack(hold);
    [hold.cols, hold.rows] = [cols, rows];
    if (cols !== 0 || rows !== 0) this.shift(hold, hold.isAsLaid, cols, rows);
  }

  /** Has the map be as it was when the garden now moved about was taken hold of. */
  private putBack({ things, layers, group }: Hold & { kind: 'move' }): void {
    const { state } = this;
    state.current.things = things;
    putLayersBack(state.current, layers);
    this.picked.set(group);
    state.bump();
  }

  /** Whether a garden lies as it would be laid out now, with nothing of it changed by hand nor by what was built beside it. */
  private isAsLaid(plan: GardenPlan, group: string): boolean {
    return isGardenAsLaid(this.state.current, group, this.laidOut(plan, group), this.grid());
  }

  /**
   * Moves a garden by so many cells. One that lies as it was laid out is laid out there anew, round whatever house it
   * comes to; one a hand has changed since goes as it stands, for none of that to be lost.
   */
  private shift({ plan, group }: { plan: GardenPlan; group: string }, isAsLaid: boolean, cols: number, rows: number) {
    const { box } = plan;
    if (isAsLaid) return this.lay({ ...plan, box: { ...box, col: box.col + cols, row: box.row + rows } }, group);
    const { state } = this;
    const grid = this.grid();
    const { across, down } = cellsApart(grid);
    const before = state.current.things ?? [];
    state.current.things = before.map((thing) =>
      thing.group === group ? { ...thing, x: thing.x + cols * across, y: thing.y + rows * down } : thing
    );
    haveGroundFollow(state.current, before, grid);
    this.picked.set(gardenMovedTo(group, cols, rows));
    state.bump();
  }

  /**
   * How far a garden may be moved of what is asked for: staying on the board, and on hexes by as many as leave it lying
   * as it does.
   */
  private stepWithin(box: CellBox, cols: number, rows: number): { readonly cols: number; readonly rows: number } {
    const { cols: across, rows: down, type } = this.grid();
    const within = (step: number, from: number, long: number, all: number) => {
      const held = clamp(wholeStep(step, this.grid()), -from, Math.max(-from, all - from - long));
      return isHexGrid(type) ? 2 * Math.trunc(held / 2) : held;
    };
    return { cols: within(cols, box.col, box.width, across), rows: within(rows, box.row, box.height, down) };
  }

  /** Lays the garden picked out anew, what stands in it elsewhere. */
  relay(): void {
    this.change((plan) => ({ ...plan, seed: seedNow(plan.seed) }));
  }

  /** Turns the garden picked, for it to be looked at from the next of its sides it has room to be. */
  turnRound(): void {
    this.change((plan) => {
      const at = ROUND.indexOf(plan.front);
      const next = [1, 2, 3].map((step) => ROUND[(at + step) % ROUND.length]);
      return { ...plan, front: next.find((side) => isRoomForGarden(plan.box, plan.kind, side)) ?? plan.front };
    });
  }

  /** Whether the garden picked has room to be one of a kind. */
  mayBe(kind: GardenKind): boolean {
    const garden = this.garden();
    return garden !== null && this.planFor(garden.box, kind) !== null;
  }

  /** Makes the garden picked one of another kind. */
  make(kind: GardenKind): void {
    this.change((plan) => {
      const made = this.planFor(plan.box, kind);
      return made ? { ...made, seed: plan.seed } : plan;
    });
    this.kind.set(kind);
  }

  /** Steps the garden picked by so many cells; answers whether there was one. */
  nudge(cols: number, rows: number): boolean {
    const [plan, group] = [this.garden(), this.picked()];
    if (!plan || !group) return false;
    if (this.isHeld()) return true;
    const step = isHexGrid(this.grid().type) ? 2 : 1;
    const by = this.stepWithin(plan.box, cols * step, rows * step);
    if (by.cols === 0 && by.rows === 0) return true;
    this.shift({ plan, group }, this.isAsLaid(plan, group), by.cols, by.rows);
    this.state.endGesture();
    return true;
  }

  /** Takes the garden picked off the map, the ground under it as it was; answers whether there was one. */
  remove(): boolean {
    const garden = this.garden();
    const group = this.picked();
    if (!garden) return false;
    if (this.isHeld()) return true;
    this.state.applyCommitted((scene) => {
      liftGardenFloor(scene, this.groundOf(garden, group), this.grid(), group!);
      scene.things = (scene.things ?? []).filter((thing) => thing.group !== group);
    });
    this.unpick();
    return true;
  }

  private change(to: (plan: GardenPlan) => GardenPlan): void {
    const garden = this.garden();
    if (!garden || this.isHeld()) return;
    const plan = to(garden);
    if (plan === garden) return;
    this.lay(plan, this.picked());
    this.state.endGesture();
  }

  private groundOf(plan: GardenPlan, group: string | null): Set<number> {
    const others = [...this.laid()].filter(([id]) => id !== group).map(([, other]) => other);
    return groundOfGarden(plan, others, this.grid());
  }

  /** A garden as it is laid out on the map as that is but for one it takes the place of. */
  private laidOut(plan: GardenPlan, instead: string | null): GardenLaid {
    const grid = this.grid();
    const ground = sceneGroundOf(this.state.current);
    const isBuiltUp = (cell: number): boolean => {
      const { x, y } = cellCenterOf(grid, cell);
      const [a, b] = [x, y].map((at) => Math.round((at / grid.sizePx) * GROUND_TREADS_PER_CELL));
      // Any of its treads tells: a stair may end half way over a cell.
      const around = Array.from({ length: GROUND_TREADS_PER_CELL }, (_, at) => at - GROUND_TREADS_PER_CELL / 2);
      return around.some((down) =>
        around.some((across) => {
          const face = ground.treads?.at(a + across, b + down)?.face;
          return face !== undefined && (BUILT_FACES.has(face) || FLOOR_FACES.has(face));
        })
      );
    };
    return gardenLaid(plan, this.builtWithout(instead), {
      grid,
      newId,
      nameOf: ({ id }) => this.t(placeableModelLabelKey(id)),
      gate: this.gate(),
      isBuiltUp,
    });
  }

  /** Lays a garden out in place of one that is there, or of none, and picks it. */
  private lay(plan: GardenPlan, instead: string | null): void {
    const { state } = this;
    const grid = this.grid();
    const scene = state.current;
    const before = instead === null ? null : gardenOf(instead);
    const { things, floors, path } = this.laidOut(plan, instead);
    if (before) liftGardenFloor(scene, this.groundOf(before, instead), grid, instead!);
    layGardenFloor(scene, floors, this.t('feature.mapEditor.garden.floorLayer'), grid, path);
    scene.things = [...(scene.things ?? []).filter((thing) => instead === null || thing.group !== instead), ...things];
    this.picked.set(things[0]?.group ?? null);
    state.bump();
  }
}

/** A number to lay a garden out by, another than the one it was laid out by before. */
function seedNow(before = 0): number {
  const seed = 1 + Math.floor(Math.random() * 999983);
  return seed === before ? seed + 1 : seed;
}

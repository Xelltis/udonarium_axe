import { computed, inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DungeonBuildService } from '@axe/application/tabletop/dungeon-build.service';
import { raisedCellsOf } from '@axe/domain/map-editor/raised-floor';
import { layRoomFloor } from '@axe/domain/map-editor/room-floor';
import { type FillStyle, type MapScene, newId } from '@axe/domain/map-editor/scene';
import { sceneGroundOf } from '@axe/domain/map-editor/scene-world';
import type { SlabLook } from '@axe/domain/map-editor/storey-things';
import { begunOver, gridOfScene, mayAddStorey, type StoreyLaid, storeysLaid } from '@axe/domain/map-editor/storeys';
import { GROUND_FACE_PICTURES } from '@axe/domain/tabletop/ground/ground-face-pictures';
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { MapEditorState } from '@axe/features/map-editor/editor/map-editor-state';

/** What the floor of a storey is laid with where nothing under it says. */
const PLAIN_FLOOR: FillStyle = { type: 'texture', textureId: 'home_planks', scale: 1, rotation: 0 };

/**
 * The storeys of the map: which there are, what the floor of each covers, and which is worked on. What is done on a
 * storey is done by the tools as on any map (see `MapEditorState.current`); here is only what is between them.
 */
@Injectable()
export class MapEditorStoreys {
  private readonly state = inject(MapEditorState);
  private readonly t = inject(TRANSLATE_FN);
  private readonly dungeonBuild = inject(DungeonBuildService);

  /** The ground of the map, which every storey stands over. */
  readonly ground = computed<GroundSurface>(() => {
    this.state.sceneTick();
    return sceneGroundOf(this.state.whole);
  });

  /** The storeys from the ground up, as each is laid out. */
  readonly laid = computed<readonly StoreyLaid[]>(() => {
    this.state.sceneTick();
    return (this.laidBefore = storeysLaid(this.state.whole, this.ground(), this.laidBefore));
  });
  private laidBefore: readonly StoreyLaid[] = [];

  readonly count = computed(() => this.laid().length);
  readonly inHand = computed(() => this.laid()[this.state.storey() - 1]);
  /** How high the storey in hand is over the one under it, in cells; none for the ground. */
  readonly rise = computed(() => {
    const [at, laid] = [this.state.storey() - 1, this.laid()];
    return at < 1 ? 0 : laid[at].floorAt - laid[at - 1].floorAt;
  });

  /**
   * What the floor of a storey is called on the table and drawn with, `top` being its picture, which is empty while it is
   * not painted yet.
   */
  lookOf(storey: number, top: string): SlabLook {
    return { name: this.t('feature.mapEditor.storeys.floor', { n: storey }), top, side: this.sidePicture() };
  }

  /** What the edges of the floors are drawn with, held in the room from when there first is one. */
  private readonly sidePicture = computed(() =>
    this.count() > 1 ? this.dungeonBuild.registerAsset(GROUND_FACE_PICTURES.timber) : ''
  );

  /** Lays another storey on top, bare or with the outer walls of the one under it and a floor within them, and takes it in hand. */
  add(copies: boolean): void {
    this.state.addStorey(copies ? (storey, below) => this.beginOver(storey, below) : undefined);
  }

  /** Whether there is room for another storey. */
  readonly mayAdd = computed(() => {
    this.state.sceneTick();
    return mayAddStorey(this.state.whole);
  });

  /** Whether the storey on top has walls that close anything in, for the next to be begun with. */
  canCopy(): boolean {
    return begunOver(this.laid()[this.count() - 1].scene).floor.size > 0;
  }

  private beginOver(storey: MapScene, below: MapScene): void {
    const { walls, floor, sill } = begunOver(below);
    if (floor.size < 1) return;
    storey.things = walls.map((wall) => ({ ...wall, id: newId() }));
    const grid = gridOfScene(storey);
    const raised = raisedCellsOf(below.layers, grid);
    const fillOf = (cells: readonly number[]) =>
      cells.map((cell) => floorFillAt(below, cell)).find((laid) => laid !== null);
    const lay = (cells: ReadonlySet<number>, fill: FillStyle) =>
      layRoomFloor(storey, cells, fill, this.t('feature.mapEditor.room.floorLayer'), grid);
    // Where some of the rooms below have floors on posts, the rest have theirs of earth, which no storey is laid with.
    const onPosts = (cells: ReadonlySet<number>) => [...cells].filter((cell) => raised.has(cell));
    lay(floor, fillOf(onPosts(floor).filter((cell) => !sill.has(cell))) ?? fillOf([...floor]) ?? PLAIN_FLOOR);
    const under = fillOf(onPosts(sill));
    if (under) lay(sill, under);
  }
}

/** What the floors of rooms are laid with at a cell of a storey, or null where none is laid there. */
function floorFillAt({ layers, cols }: MapScene, cell: number): FillStyle | null {
  const key = `${cell % cols},${Math.floor(cell / cols)}`;
  for (const layer of [...layers].reverse()) {
    if (layer.kind === 'cell' && layer.visible && layer.rooms && layer.cells[key]) return layer.cells[key];
  }
  return null;
}

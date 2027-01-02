import type { BuildingStorey } from '@axe/domain/map-editor/building-laying';
import { doorAcross, doorLook } from '@axe/domain/map-editor/doors';
import { type Fitter, roomFitted } from '@axe/domain/map-editor/room-fitting';
import { wallOfStyle, wallsOver } from '@axe/domain/map-editor/room-making';
import { floorOfKind, type RoomStyle, roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { aroundCell, builtOn, roomAt, wayThrough } from '@axe/domain/map-editor/rooms';
import type { FillStyle } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { SPIRAL_STAIR } from '@axe/domain/map-editor/stairwells';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { type MapSpot, wholeTurn } from '@axe/domain/map-editor/thing-hands';
import { wallDressed } from '@axe/domain/map-editor/thing-look';
import { TowerHull } from '@axe/domain/map-editor/tower-hull';
import { type TextureId, tileCellsOf } from '@axe/domain/media/texture-catalog';
import { cellCenterOf } from '@axe/domain/tabletop/fog/cell-grid';
import { type PlaceableModel, placeableModelOf } from '@axe/domain/tabletop/placeable-models';

/**
 * A tower as it was asked for: round which cell, how far out its wall goes, which way its stair lies, how many floors
 * it has, and whether anything is set out in it.
 */
export interface TowerPlan {
  readonly middle: number;
  readonly reach: number;
  readonly toward: MapSpot;
  readonly levels: number;
  readonly isFitted: boolean;
  readonly seed: number;
}

/** What building a tower needs of whoever asks for it, besides what fitting its rooms out does. */
export interface Mason extends Fitter {
  readonly nameOfModel: (model: PlaceableModel) => string;
}

/** How many floors a tower has under its roof, at least and at most. */
export const TOWER_LEVELS = { least: 2, most: 5 } as const;
/** How tall a floor of a tower is, and how high the wall round its roof stands, in cells. */
export const TOWER_TALL = 2;
const PARAPET = 0.9;
/** From how far out on a tower the roof over its telescope is left open round the cell in its middle as well. */
const WIDE_FROM = 4;

const ROOF: TextureId = 'flagstone_worn';

/**
 * What the rooms of a tower are, from the ground up, by how many floors it has: a hall to come into, and the one the
 * stars are watched from under its roof.
 */
const ROOMS: Readonly<Record<number, readonly string[]>> = {
  2: ['greatHall', 'observatory'],
  3: ['greatHall', 'library', 'observatory'],
  4: ['greatHall', 'library', 'laboratory', 'observatory'],
  5: ['greatHall', 'bedroom', 'library', 'laboratory', 'observatory'],
};

/** The chart of the stars its floor is laid with, drawn round the middle of a room as wide as that is. */
function starsRound(at: MapSpot, reach: number): FillStyle {
  const scale = (2 * reach - 0.5) / tileCellsOf('star_mosaic');
  const half = (scale * tileCellsOf('star_mosaic')) / 2;
  return { type: 'texture', textureId: 'star_mosaic', scale, rotation: 0, from: { x: at.x - half, y: at.y - half } };
}

/** Where things are set out in a tower, one storey after another. */
class Building {
  readonly hull: TowerHull;
  readonly style: RoomStyle = roomStyleOf('stoneTower');

  constructor(
    readonly plan: TowerPlan,
    readonly mason: Mason
  ) {
    this.hull = new TowerHull(mason.grid, plan.middle, plan.reach, plan.toward);
  }

  spotOf(cell: number): MapSpot {
    const { x, y } = cellCenterOf(this.mason.grid, cell);
    return { x: x / this.mason.grid.sizePx, y: y / this.mason.grid.sizePx };
  }

  /** The wall over some cells of it, with a door in some of them and a window in others, each hung along the whole of it. */
  walls(cells: readonly number[], height: number, doors: readonly number[], lights: readonly number[]): SceneThing[] {
    const { mason, style, hull } = this;
    const plain = wallOfStyle(style, mason, height);
    const lit = { ...wallDressed(plain, 'window'), name: mason.nameOf('window') };
    const whole = builtOn(wallsOver([...hull.wall, ...hull.turret], plain, mason), mason.grid);
    const look = doorLook(style, mason.nameOf('door'), height, mason.pictures.door(style.door));
    const isPlain = (cell: number) => !doors.includes(cell) && !lights.includes(cell);
    return [
      ...wallsOver(cells.filter(isPlain), plain, mason),
      ...wallsOver(lights, lit, mason),
      ...doors.map((cell) => doorAcross(cell, wayThrough(whole, mason.grid, cell), look, mason)),
    ];
  }

  /** The stair from one floor up to the next, come onto from the side of its rooms. */
  stair(height: number): SceneThing[] {
    const { mason, hull } = this;
    const made = placeableModelOf(SPIRAL_STAIR);
    if (!made) return [];
    const thing = bundledThing(made, mason.nameOfModel(made));
    const treads = [...hull.shaft].map((cell) => this.spotOf(cell));
    const middle = (of: 'x' | 'y') => treads.reduce((sum, tread) => sum + tread[of], 0) / treads.length;
    const at = { x: middle('x'), y: middle('y') };
    const { x, y } = hull.out;
    return [
      {
        ...thing,
        ...{ id: mason.newId(), ...at },
        // It is come onto from the tower, whichever way out of that it lies.
        turn: wholeTurn(Math.round((Math.atan2(x, -y) * 180) / Math.PI)),
        look: { ...thing.look, height },
      },
    ];
  }

  /**
   * What a room of the tower is furnished with, as its style fits one of a kind out; the same things where it holds
   * nothing of it.
   */
  fitted(things: SceneThing[], kindId: string, height: number, seed: number): SceneThing[] {
    const { mason, style, plan } = this;
    const room = roomAt(builtOn(things, mason.grid), mason.grid, plan.middle);
    const kind = style.kinds.find(({ id }) => id === kindId);
    return (plan.isFitted && room && kind && roomFitted(things, room, style, kind, height, seed, mason)) || things;
  }

  /** One of its floors: its rooms and the well of its stair, each lit by a window in every wall it has no door in. */
  storey(level: number, height: number): BuildingStorey {
    const { hull, plan, style } = this;
    const cells = [...hull.wall, ...hull.turret];
    const doors = [hull.landing, ...(level === 0 ? [hull.entry] : [])];
    const lights = [...hull.lights, hull.slit, ...(level === 0 ? [] : [hull.entry])];
    const kindId = ROOMS[plan.levels][level];
    const things = [...this.walls(cells, height, doors, lights), ...this.stair(height)];
    const kind = plan.isFitted ? (style.kinds.find(({ id }) => id === kindId) ?? null) : null;
    const isStarred = kind?.id === 'observatory';
    const fill: FillStyle = isStarred
      ? starsRound(this.spotOf(plan.middle), plan.reach)
      : { type: 'texture', textureId: floorOfKind(style, kind), scale: 1, rotation: 0 };
    const under: FillStyle = { type: 'texture', textureId: style.floor, scale: 1, rotation: 0 };
    return {
      things: this.fitted(things, kindId, height, plan.seed + level),
      floors: new Map([
        ...[...hull.turret, ...hull.shaft].map((cell) => [cell, under] as const),
        ...[...hull.wall, ...hull.within].map((cell) => [cell, fill] as const),
      ]),
    };
  }

  /**
   * Its roof, a wall to look out over round it, the head of its stair going on up past that; open in the middle where a
   * telescope looks out through it.
   */
  roof(height: number): BuildingStorey {
    const { hull, plan, mason, style } = this;
    const beside = [...hull.shaft].flatMap((cell) => aroundCell(mason.grid, cell));
    const head = new Set([...hull.turret, ...beside.filter((cell) => hull.wall.has(cell))]);
    const low = {
      ...wallOfStyle({ ...style, wall: 'tower_parapet' }, mason, PARAPET),
      ...{ blocksSight: false, blocksLight: false },
    };
    const open = plan.isFitted
      ? new Set([plan.middle, ...(plan.reach >= WIDE_FROM ? aroundCell(mason.grid, plan.middle) : [])])
      : new Set<number>();
    const fill: FillStyle = { type: 'texture', textureId: ROOF, scale: 1, rotation: 0 };
    const laid = [...hull.cells].filter((cell) => !open.has(cell));
    const along = [...hull.wall].filter((cell) => !head.has(cell));
    return {
      things: [...wallsOver(along, low, mason), ...this.walls([...head], height, [hull.landing], [hull.slit])],
      floors: new Map(laid.map((cell) => [cell, fill] as const)),
    };
  }
}

/**
 * A tower built from the ground up: a room to every floor, from the hall it is come into to the one under its roof the stars
 * are watched from, a stair winding up in a small tower against its side, and a roof to look out from over a parapet.
 * `heights` are how tall its floors are, from the lowest, where the storeys of the map have them so already.
 */
export function towerLaid(plan: TowerPlan, mason: Mason, heights: readonly number[] = []): readonly BuildingStorey[] {
  const building = new Building(plan, mason);
  if (!building.hull.isOnBoard) return [];
  const tallAt = (level: number) => heights[level] ?? TOWER_TALL;
  return [
    ...Array.from({ length: plan.levels }, (_, level) => building.storey(level, tallAt(level))),
    building.roof(tallAt(plan.levels)),
  ];
}

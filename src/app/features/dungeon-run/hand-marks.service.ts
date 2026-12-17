import { computed, inject, Injectable } from '@angular/core';
import { type HandTurn, HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { cellsToPutAt } from '@axe/domain/rules5e/hand';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCenterOf, cellCount, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { walkedHeightAt } from '@axe/domain/tabletop/move/landing-height';
import { pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import {
  moveRangeOutline,
  moveRangePolygons,
  wayRunsOn,
} from '@axe/features/tabletop/table-move-range-overlay/move-range-render';
import {
  type FloorFill,
  type FloorMark,
  type FloorMarkLayer,
  floorMarkLayersOf,
  type FloorStroke,
  layFloorMarks,
} from '@axe/ui/tabletop/floor-marks';

/** How far over the ground each kind of mark lies: where to walk lowest, then what is pointed at, clear of it. */
const REACH_LIFT = 3;
const POINTED_LIFT = 4;

const REACH_FILL: FloorFill = { colour: 'rgb(90, 170, 255)', opacity: 0.2 };
const REACH_EDGE: FloorStroke = { colour: 'rgba(120, 200, 255, 0.95)', widthPx: 3, round: true };
/** Where to walk while something else is taken up: its edge alone, so that what that is for stands out. */
const REACH_EDGE_QUIET: FloorStroke = { ...REACH_EDGE, opacity: 0.45 };
/** Where something thrown may land: laid over the whole of a room at times, so faint. */
const PUT_FILL: FloorFill = { colour: 'rgb(255, 206, 140)', opacity: 0.14 };
const PUT_EDGE: FloorStroke = { colour: 'rgb(255, 214, 150)', widthPx: 2, round: true, opacity: 0.4 };
const TAKEN_FILL: FloorFill = { colour: 'rgb(255, 120, 50)', opacity: 0.34 };
const TAKEN_EDGE: FloorStroke = { colour: 'rgba(255, 176, 110, 0.95)', widthPx: 4, round: true };

const WAY_PX = 5;
const WAY_COLOUR = 'rgba(255, 236, 140, 0.95)';
const WAY_DARING = 'rgba(255, 132, 92, 0.98)';
const WAY_SHADOW = 'rgba(0, 0, 0, 0.55)';
const WAY_HEAD_PX = 16;
const LANDING: FloorStroke = { colour: 'rgba(255, 255, 255, 0.95)', widthPx: 3 };

const FOE_RING = 'rgb(255, 86, 72)';
const FRIEND_RING = 'rgb(118, 232, 142)';
/** Somebody of the own side about to be caught in what is meant for the other. */
const CAUGHT_FRIEND_RING = 'rgb(255, 222, 70)';
/** How far from the middle of a piece the ring about it runs, as a share of how far the piece itself reaches. */
const RING_AT = 1.2;

/**
 * What a hand may do in its turn, shown on the floor as it chooses: the ground it can walk to, a ring about
 * everybody what it has taken up may be turned on, where something thrown may land, and, of whatever is
 * pointed at, the way there or the ground it would take in.
 */
@Injectable()
export class HandMarksService {
  private readonly hand = inject(HandTurnService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly places = inject(PiecePlaceService);
  private readonly tabletop = inject(TabletopService);

  /** How high whoever walks over each cell stands there, worked out for the cells asked about alone. */
  private readonly levels = computed(() => {
    const turn = this.hand.laidOut();
    return turn && levelsOf(turn);
  });

  private readonly reach = computed<readonly FloorMarkLayer[]>(() => {
    const turn = this.hand.laidOut();
    const levels = this.levels();
    if (!turn || !levels) return [];
    const { grid } = turn.board;
    const armed = this.hand.armed();
    if (!armed) return areaLayers(grid, turn.reach.cells, levels, REACH_LIFT, REACH_EDGE, REACH_FILL);
    if (armed.asks !== 'place') return areaLayers(grid, turn.reach.cells, levels, REACH_LIFT, REACH_EDGE_QUIET);
    const puts = cellsToPutAt(turn.battle, turn.current.fighter, armed.key);
    return areaLayers(grid, puts, levels, REACH_LIFT, PUT_EDGE, PUT_FILL);
  });

  private readonly pointed = computed<readonly FloorMarkLayer[]>(() => {
    const turn = this.hand.laidOut();
    const levels = this.levels();
    if (!turn || !levels) return [];
    return floorMarkLayersOf([
      ...this.takenLayers(turn, levels),
      ...this.wayLayers(turn, levels),
      ...this.ringLayers(turn),
    ]);
  });

  constructor() {
    layFloorMarks('hand-reach', this.reach);
    layFloorMarks('hand-pointed', this.pointed);
  }

  private takenLayers({ board: { grid } }: HandTurn, levels: Levels): FloorMarkLayer[] {
    const taken = this.hand.taken();
    return taken ? areaLayers(grid, taken.cells, levels, POINTED_LIFT, TAKEN_EDGE, TAKEN_FILL) : [];
  }

  /** The way that would be walked to the cell pointed at, or to where whoever is pointed at comes in reach. */
  private wayLayers({ board: { grid }, reach }: HandTurn, levels: Levels): FloorMarkLayer[] {
    const { who, cell } = this.hand.pointed();
    const to = this.hand.armed() ? this.hand.prospects().find((one) => one.who === who && one.feet > 0)?.from : cell;
    if (to === undefined || to === null || !reach.cells.includes(to)) return [];
    const way = reach.wayTo(to);
    const colour = reach.isDaring(to) ? WAY_DARING : WAY_COLOUR;
    const heights = [...new Set(way.map(levels))];
    return heights.map((height) => {
      const isHere = (one: number): boolean => levels(one) === height;
      const marks = wayRunsOn(way, isHere).flatMap((run) => lineMarks(grid, run, colour));
      if (isHere(to)) marks.push(...endMarks(grid, way, colour));
      return { heightPx: height + POINTED_LIFT, marks };
    });
  }

  private ringLayers({ board }: HandTurn): FloorMarkLayer[] {
    const pieceOf = (mark: string): GameCharacter | undefined => board.cast.find((one) => one.mark === mark)?.piece;
    const armed = this.hand.armed();
    const caught = this.hand.taken()?.caught ?? [];
    const picked = this.hand.isPicking() ? this.hand.picked() : [];
    const { who: pointed } = this.hand.pointed();
    const rings = [
      ...caught.map(({ who, isFriend }) => ({ who, colour: isFriend ? CAUGHT_FRIEND_RING : FOE_RING, isLoud: true })),
      ...this.hand.prospects().map(({ who }) => ({
        who,
        colour: armed?.asks === 'ally' ? FRIEND_RING : FOE_RING,
        isLoud: who === pointed || picked.includes(who),
      })),
    ];
    return rings.flatMap(({ who, colour, isLoud }) => {
      const piece = pieceOf(who);
      return piece ? [this.ringOf(piece, colour, isLoud)] : [];
    });
  }

  private ringOf(piece: GameCharacter, colour: string, isLoud: boolean): FloorMarkLayer {
    this.objectChange.versionOf(piece.identifier)();
    const { x, y, z } = this.places.standingCentreOf(piece);
    const r = pieceCentreOffsetPx(piece, this.tabletop.gridSize()) * RING_AT;
    const stroke = { colour, widthPx: isLoud ? 7 : 4, opacity: isLoud ? 1 : 0.75 };
    const fill = { colour, opacity: isLoud ? 0.3 : 0.1 };
    return { heightPx: z + POINTED_LIFT, marks: [{ kind: 'circle', x, y, r, fill, stroke }] };
  }
}

type Levels = (cell: number) => number;

function levelsOf({ board: { table, grid }, current }: HandTurn): Levels {
  const { terrains } = table;
  const known = new Map<number, number>();
  return (cell) => {
    let level = known.get(cell);
    if (level === undefined) {
      const { x, y } = cellCenterOf(grid, cell);
      level = walkedHeightAt(terrains, grid.sizePx, x, y, grid.type, current.piece.posZ);
      known.set(cell, level);
    }
    return level;
  };
}

/** Cells filled in and edged, those at each height on a layer of their own. */
function areaLayers(
  grid: CellGrid,
  cells: readonly number[],
  levels: Levels,
  lift: number,
  edge: FloorStroke,
  fill?: FloorFill
): FloorMarkLayer[] {
  const byHeight = new Map<number, CellBits>();
  for (const cell of cells) {
    const height = levels(cell);
    const bits = byHeight.get(height) ?? new CellBits(cellCount(grid));
    bits.set(cell);
    byHeight.set(height, bits);
  }
  return [...byHeight].map(([height, bits]) => ({
    heightPx: height + lift,
    marks: [
      ...(fill
        ? moveRangePolygons(grid, bits).map((points): FloorMark => ({ kind: 'line', points, closed: true, fill }))
        : []),
      ...moveRangeOutline(grid, bits).map(({ x1, y1, x2, y2 }): FloorMark => ({
        kind: 'line',
        points: [
          { x: x1, y: y1 },
          { x: x2, y: y2 },
        ],
        stroke: edge,
      })),
    ],
  }));
}

/** A stretch of a way, with a shadow under it. */
function lineMarks(grid: CellGrid, way: readonly number[], colour: string): FloorMark[] {
  const points = way.map((cell) => cellCenterOf(grid, cell));
  return [
    { kind: 'line', points, stroke: { colour: WAY_SHADOW, widthPx: WAY_PX + 3, round: true } },
    { kind: 'line', points, stroke: { colour, widthPx: WAY_PX, round: true } },
  ];
}

/** Where a way ends: the cell stood on, and the head of an arrow into it. */
function endMarks(grid: CellGrid, way: readonly number[], colour: string): FloorMark[] {
  const [before, end] = way.slice(-2).map((cell) => cellCenterOf(grid, cell));
  const bits = new CellBits(cellCount(grid));
  bits.set(way[way.length - 1]);
  const [points] = moveRangePolygons(grid, bits);
  const angle = Math.atan2(end.y - before.y, end.x - before.x);
  const wing = (turn: number) => ({
    x: end.x - WAY_HEAD_PX * Math.cos(angle + turn),
    y: end.y - WAY_HEAD_PX * Math.sin(angle + turn),
  });
  return [
    { kind: 'line', points, closed: true, stroke: LANDING },
    {
      kind: 'line',
      points: [end, wing(Math.PI / 6), wing(-Math.PI / 6)],
      closed: true,
      fill: { colour },
      stroke: { colour: WAY_SHADOW, widthPx: 2 },
    },
  ];
}

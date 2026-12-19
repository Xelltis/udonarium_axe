import { computed, inject, Injectable } from '@angular/core';
import { type HandTurn, HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { cellsToPutAt } from '@axe/domain/rules5e/hand';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import {
  type Levels,
  levelsOn,
  POINTED_LIFT,
  WAY_COLOUR,
  WAY_DARING,
  wayLayersOf,
} from '@axe/features/dungeon-run/way-marks';
import { moveRangeOutline, moveRangePolygons } from '@axe/features/tabletop/table-move-range-overlay/move-range-render';
import {
  type FloorFill,
  type FloorMark,
  type FloorMarkLayer,
  floorMarkLayersOf,
  type FloorStroke,
  layFloorMarks,
} from '@axe/ui/tabletop/floor-marks';

/** How far over the ground the ground to walk to lies, under what is pointed at. */
const REACH_LIFT = 3;

const REACH_FILL: FloorFill = { colour: 'rgb(90, 170, 255)', opacity: 0.2 };
const REACH_EDGE: FloorStroke = { colour: 'rgba(120, 200, 255, 0.95)', widthPx: 3, round: true };
/** Where to walk while something else is taken up: its edge alone, so that what that is for stands out. */
const REACH_EDGE_QUIET: FloorStroke = { ...REACH_EDGE, opacity: 0.45 };
/** Where something thrown may land: laid over the whole of a room at times, so faint. */
const PUT_FILL: FloorFill = { colour: 'rgb(255, 206, 140)', opacity: 0.14 };
const PUT_EDGE: FloorStroke = { colour: 'rgb(255, 214, 150)', widthPx: 2, round: true, opacity: 0.4 };
const TAKEN_FILL: FloorFill = { colour: 'rgb(255, 120, 50)', opacity: 0.34 };
const TAKEN_EDGE: FloorStroke = { colour: 'rgba(255, 176, 110, 0.95)', widthPx: 4, round: true };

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
    return wayLayersOf(grid, reach.wayTo(to), levels, reach.isDaring(to) ? WAY_DARING : WAY_COLOUR);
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

function levelsOf({ board: { table, grid }, current }: HandTurn): Levels {
  return levelsOn(table.terrains, grid, current.piece.posZ);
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

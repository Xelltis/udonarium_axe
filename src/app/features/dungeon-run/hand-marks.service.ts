import { computed, DestroyRef, effect, inject, Injectable } from '@angular/core';
import { HandPlacesService } from '@axe/application/adventure/hand-places.service';
import { type HandTurn, HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { HandWallService } from '@axe/application/adventure/hand-wall.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { GroundService } from '@axe/application/tabletop/ground.service';
import { PiecePlaceService } from '@axe/application/tabletop/piece-place.service';
import { SpellWallsService } from '@axe/application/tabletop/spell-walls.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import { cellsToPutAt } from '@axe/domain/rules5e/hand';
import { thingIn } from '@axe/domain/rules5e/struck-things';
import { cellCenterOf } from '@axe/domain/tabletop/fog/cell-grid';
import { pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import { areaLayers } from '@axe/features/dungeon-run/area-marks';
import { HandPressService } from '@axe/features/dungeon-run/hand-press.service';
import { raisedWalls } from '@axe/features/dungeon-run/standing-marks/raised-walls';
import { wallLayersOf } from '@axe/features/dungeon-run/wall-chips/wall-marks';
import {
  type Levels,
  levelsOn,
  POINTED_LIFT,
  WAY_COLOUR,
  WAY_DARING,
  wayLayersOf,
} from '@axe/features/dungeon-run/way-marks';
import {
  type FloorFill,
  type FloorMark,
  type FloorMarkLayer,
  floorMarkLayersOf,
  type FloorStroke,
  layFloorMarks,
} from '@axe/ui/tabletop/floor-marks';

/** The name the wall a hand lays stands under among all those on the table, faintly, till it is cast. */
const HAND = 'hand';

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
/** Where the places a hand puts one by one are, over all they take in. */
const PLACE_PUT_FILL: FloorFill = { colour: 'rgb(255, 244, 190)', opacity: 0.6 };
const PLACE_PUT_EDGE: FloorStroke = { colour: 'rgb(255, 250, 225)', widthPx: 5, round: true };
/** One of those too far from all the others to be put there with them. */
const STRAY_FILL: FloorFill = { colour: 'rgb(255, 86, 72)', opacity: 0.35 };
const STRAY_EDGE: FloorStroke = { colour: 'rgb(255, 86, 72)', widthPx: 5, round: true, dash: [8, 6] };

const FOE_RING = 'rgb(255, 86, 72)';
const FRIEND_RING = 'rgb(118, 232, 142)';
/** Where a thing may be struck that what is taken up may be turned on: faint, and full where the hand is on it. */
const THING_FILL: FloorFill = { colour: FOE_RING, opacity: 0.1 };
const THING_EDGE: FloorStroke = { colour: FOE_RING, widthPx: 3, round: true, opacity: 0.6 };
const THING_FILL_LOUD: FloorFill = { colour: FOE_RING, opacity: 0.32 };
const THING_EDGE_LOUD: FloorStroke = { colour: FOE_RING, widthPx: 5, round: true };
/** Somebody of the own side about to be caught in what is meant for the other. */
const CAUGHT_FRIEND_RING = 'rgb(255, 222, 70)';
/** How far from the middle of a piece the ring about it runs, as a share of how far the piece itself reaches. */
const RING_AT = 1.2;
/** The tick over the ring of one picked of whom an area catches, and the dark under it that keeps it seen. */
const TICK: FloorStroke = { colour: 'rgb(255, 209, 102)', widthPx: 5, round: true };
const TICK_UNDER: FloorStroke = { colour: 'rgba(27, 20, 6, 0.85)', widthPx: 9, round: true };

/**
 * How a ring is drawn: loud about whom the hand is on, quiet about the rest it may be turned on, ticked about one
 * picked of whom an area catches, and faint about one left out of it.
 */
type RingLook = 'loud' | 'quiet' | 'ticked' | 'left';

/**
 * What a hand may do in its turn, shown on the floor as it chooses: the ground it can walk to, a ring about
 * everybody what it has taken up may be turned on, where something thrown may land, where something carried off
 * may be put down, and, of whatever is pointed at, the way there or the ground it would take in.
 */
@Injectable()
export class HandMarksService {
  private readonly hand = inject(HandTurnService);
  private readonly press = inject(HandPressService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly places = inject(PiecePlaceService);
  private readonly walls = inject(HandWallService);
  private readonly puts = inject(HandPlacesService);
  private readonly tabletop = inject(TabletopService);
  private readonly ground = inject(GroundService);
  private readonly spellWalls = inject(SpellWallsService);

  /** How high whoever walks over each cell stands there, worked out for the cells asked about alone. */
  private readonly levels = computed(() => {
    const turn = this.hand.laidOut();
    return turn && levelsOf(turn);
  });

  /**
   * Where what is carried off from the one pressed may be put down, and the cell chosen for it, or else pointed at
   * among those, each over the space it would take up there; nothing while nothing is carried off.
   */
  private readonly carried = computed<readonly FloorMarkLayer[]>(() => {
    const turn = this.hand.laidOut();
    const levels = this.levels();
    const { who } = this.press.pressed();
    const carry = who === null ? null : this.hand.carryOf(who);
    if (!turn || !levels || !carry) return [];
    const { grid } = turn.board;
    const { cell: pointed } = this.hand.pointed();
    const at = carry.cell ?? (pointed === null ? null : carry.putAt(pointed));
    const spaceOf = (cells: readonly number[]): number[] => [
      ...new Set(cells.flatMap((one) => footprintOf(grid, { at: one, span: carry.span }))),
    ];
    return [
      ...areaLayers(grid, spaceOf(carry.cells), levels, REACH_LIFT, PUT_EDGE, PUT_FILL),
      ...(at === null ? [] : areaLayers(grid, spaceOf([at]), levels, POINTED_LIFT, TAKEN_EDGE, TAKEN_FILL)),
    ];
  });

  private readonly reach = computed<readonly FloorMarkLayer[]>(() => {
    const turn = this.hand.laidOut();
    const levels = this.levels();
    if (!turn || !levels) return [];
    const { grid } = turn.board;
    const carried = this.carried();
    if (carried.length > 0) return carried;
    const armed = this.hand.armed();
    if (!armed && !this.hand.isPoising()) {
      return areaLayers(grid, turn.reach.cells, levels, REACH_LIFT, REACH_EDGE, REACH_FILL);
    }
    if (armed?.asks === 'wall')
      return areaLayers(grid, [...this.walls.starts()], levels, REACH_LIFT, PUT_EDGE, PUT_FILL);
    if (this.puts.isPutting()) return areaLayers(grid, [...this.puts.spots()], levels, REACH_LIFT, PUT_EDGE, PUT_FILL);
    if (armed?.asks !== 'place') return areaLayers(grid, turn.reach.cells, levels, REACH_LIFT, REACH_EDGE_QUIET);
    const puts = cellsToPutAt(turn.battle, turn.current.fighter, armed.key);
    return areaLayers(grid, puts, levels, REACH_LIFT, PUT_EDGE, PUT_FILL);
  });

  private readonly pointed = computed<readonly FloorMarkLayer[]>(() => {
    const turn = this.hand.laidOut();
    const levels = this.levels();
    if (!turn || !levels) return [];
    return floorMarkLayersOf([
      ...this.takenLayers(turn, levels),
      ...wallLayersOf(turn, this.walls, levels),
      ...this.placeLayers(turn, levels),
      ...this.thingLayers(turn, levels),
      ...this.wayLayers(turn, levels),
      ...this.ringLayers(turn),
    ]);
  });

  /** The wall a hand lays, where it would stand. */
  private readonly rising = computed(() => {
    const turn = this.hand.laidOut();
    const levels = this.levels();
    const wall = this.walls.rising();
    if (!turn || !levels || !wall) return [];
    const { grid } = turn.board;
    return raisedWalls(
      HAND,
      grid,
      wall,
      (cell) => {
        const { x, y } = cellCenterOf(grid, cell);
        return levels(cell) + this.ground.heightPxAt(x, y);
      },
      true
    );
  });

  constructor() {
    layFloorMarks('hand-reach', this.reach);
    layFloorMarks('hand-pointed', this.pointed);
    effect(() => this.spellWalls.stand(HAND, this.rising()));
    inject(DestroyRef).onDestroy(() => this.spellWalls.stand(HAND, []));
  }

  private takenLayers({ board: { grid } }: HandTurn, levels: Levels): FloorMarkLayer[] {
    const taken = this.hand.taken();
    return taken ? areaLayers(grid, taken.cells, levels, POINTED_LIFT, TAKEN_EDGE, TAKEN_FILL) : [];
  }

  /** What the places put one by one take in, with one more where that would be put, and where each of them is. */
  private placeLayers({ board: { grid } }: HandTurn, levels: Levels): FloorMarkLayer[] {
    const shown = this.puts.shown();
    if (!shown) return [];
    const next = this.puts.next();
    const points = [...this.puts.points(), ...(next === null ? [] : [next])];
    const near = points.filter((cell) => !shown.stray.includes(cell));
    return [
      ...areaLayers(grid, shown.taken.cells, levels, POINTED_LIFT, TAKEN_EDGE, TAKEN_FILL),
      ...near.flatMap((cell) => areaLayers(grid, [cell], levels, POINTED_LIFT, PLACE_PUT_EDGE, PLACE_PUT_FILL)),
      ...shown.stray.flatMap((cell) => areaLayers(grid, [cell], levels, POINTED_LIFT, STRAY_EDGE, STRAY_FILL)),
    ];
  }

  /** The way that would be walked to the cell pointed at, or to where whoever is pointed at comes in reach. */
  private wayLayers({ board: { grid }, reach: walks, comes }: HandTurn, levels: Levels): FloorMarkLayer[] {
    const { who, cell } = this.hand.pointed();
    const reach = this.hand.armed() ? comes : walks;
    const to = this.hand.armed() ? this.hand.prospects().find((one) => one.who === who && one.feet > 0)?.from : cell;
    if (to === undefined || to === null || !reach.cells.includes(to)) return [];
    return wayLayersOf(grid, reach.wayTo(to), levels, reach.isDaring(to) ? WAY_DARING : WAY_COLOUR);
  }

  /** Where the things may be struck that what has been taken up may be turned on: webs, limbs and sections of walls. */
  private thingLayers({ battle, board: { grid } }: HandTurn, levels: Levels): FloorMarkLayer[] {
    const { who: pointed } = this.hand.pointed();
    const { who: pressed } = this.press.pressed();
    const picked = this.hand.isPicking() ? this.hand.picked() : [];
    return this.hand.prospects().flatMap(({ who }) => {
      const thing = thingIn(battle, who);
      if (!thing) return [];
      const cells = [...new Set(thing.spots.flatMap((spot) => footprintOf(grid, spot)))];
      const isLoud = who === pointed || who === pressed || picked.includes(who);
      return isLoud
        ? areaLayers(grid, cells, levels, POINTED_LIFT, THING_EDGE_LOUD, THING_FILL_LOUD)
        : areaLayers(grid, cells, levels, REACH_LIFT, THING_EDGE, THING_FILL);
    });
  }

  private ringLayers({ board }: HandTurn): FloorMarkLayer[] {
    const pieceOf = (mark: string): GameCharacter | undefined => board.cast.find((one) => one.mark === mark)?.piece;
    const armed = this.hand.armed();
    const caught = this.hand.taken()?.caught ?? this.puts.shown()?.taken.caught ?? this.walls.taken();
    const picked = this.hand.isPicking() ? this.hand.picked() : [];
    const { who: pointed, cell } = this.hand.pointed();
    const { who: pressed } = this.press.pressed();
    const picks = this.puts.picks() ?? (cell === null ? null : this.hand.picksAt(cell));
    const isOn = new Map(picks?.ones.map(({ who, isOn }) => [who, isOn]));
    const lookOf = (who: string): RingLook => {
      const on = isOn.get(who);
      return on === undefined ? 'loud' : on ? 'ticked' : 'left';
    };
    const reached = caught.filter((one) => !('isBeyond' in one && one.isBeyond) || isOn.get(one.who) === false);
    const rings = [
      ...reached.map(({ who, isFriend }) => ({
        who,
        colour: isFriend ? CAUGHT_FRIEND_RING : FOE_RING,
        look: lookOf(who),
      })),
      ...(this.walls.stage() === 'spare' ? this.walls.spared() : []).map(({ who, isOn: isLetBy }) => ({
        who,
        colour: FRIEND_RING,
        look: (isLetBy ? 'ticked' : 'left') as RingLook,
      })),
      ...this.hand.prospects().map(({ who, isOther = false }) => ({
        who,
        colour: (armed?.asks === 'ally') !== isOther ? FRIEND_RING : FOE_RING,
        look: (who === pointed || who === pressed || picked.includes(who) ? 'loud' : 'quiet') as RingLook,
      })),
    ];
    return rings.flatMap(({ who, colour, look }) => {
      const piece = pieceOf(who);
      return piece ? [this.ringOf(piece, colour, look)] : [];
    });
  }

  private ringOf(piece: GameCharacter, colour: string, look: RingLook): FloorMarkLayer {
    this.objectChange.versionOf(piece.identifier)();
    const { x, y, z } = this.places.standingCentreOf(piece);
    const r = pieceCentreOffsetPx(piece, this.tabletop.gridSize()) * RING_AT;
    const ring: FloorMark = { kind: 'circle', x, y, r, ...RING_LOOKS[look](colour) };
    return { heightPx: z + POINTED_LIFT, marks: look === 'ticked' ? [ring, ...tickBy(x, y, r)] : [ring] };
  }
}

/** The stroke and fill of a ring of a colour, as it looks. */
const RING_LOOKS: Record<RingLook, (colour: string) => { stroke: FloorStroke; fill: FloorFill }> = {
  loud: (colour) => ({ stroke: { colour, widthPx: 7, opacity: 1 }, fill: { colour, opacity: 0.3 } }),
  ticked: (colour) => ({ stroke: { colour, widthPx: 7, opacity: 1 }, fill: { colour, opacity: 0.3 } }),
  quiet: (colour) => ({ stroke: { colour, widthPx: 4, opacity: 0.75 }, fill: { colour, opacity: 0.1 } }),
  left: (colour) => ({ stroke: { colour, widthPx: 3, opacity: 0.45, dash: [6, 5] }, fill: { colour, opacity: 0.05 } }),
};

/** A tick at the upper right of a ring about a middle, over the dark that keeps it seen on any ground. */
function tickBy(x: number, y: number, r: number): FloorMark[] {
  const size = r * 0.5;
  const at = { x: x + r * 0.7, y: y - r * 0.7 };
  const points = [
    { x: at.x - size * 0.5, y: at.y },
    { x: at.x - size * 0.1, y: at.y + size * 0.4 },
    { x: at.x + size * 0.6, y: at.y - size * 0.45 },
  ];
  return [
    { kind: 'line', points, stroke: TICK_UNDER },
    { kind: 'line', points, stroke: TICK },
  ];
}

function levelsOf({ board: { table, grid }, current }: HandTurn): Levels {
  return levelsOn(table.terrains, grid, current.piece.posZ);
}

import { GameCharacter } from '@axe/domain/character/game-character';
import { PartyAlliance } from '@axe/domain/party/party-alliance';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellCount, CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { CellWalls, crossesWall } from '@axe/domain/tabletop/move/cell-walls';
import type { DeckLevels } from '@axe/domain/tabletop/move/deck-levels';
import { allowsDiagonal } from '@axe/domain/tabletop/move/diagonal-move';
import {
  breakOutToll,
  Engagement,
  engagementOf,
  engagementsOn,
  Fights,
  fightsByCell,
  leavesFight,
} from '@axe/domain/tabletop/move/engagement';
import { isWalkableStep } from '@axe/domain/tabletop/move/landing-height';
import { moveBlockMapOn } from '@axe/domain/tabletop/move/move-block-map';
import { MoveModeTerms, moveModeTermsOf } from '@axe/domain/tabletop/move/move-mode';
import { STEPS_PER_CELL, stepsFor } from '@axe/domain/tabletop/move/move-steps';
import { pieceFitsOn } from '@axe/domain/tabletop/move/piece-footprint';
import { PassageCells, passageCells, PiecePassageMode } from '@axe/domain/tabletop/move/piece-passage';
import { PieceRelation } from '@axe/domain/tabletop/move/piece-relation';
import { reachableCells, ReachOptions } from '@axe/domain/tabletop/move/reachable-cells';
import type { StoreyGoing, WalkLevels } from '@axe/domain/tabletop/move/walk-levels';
import { isHostileTo, zoneOfControl } from '@axe/domain/tabletop/move/zone-of-control';
import { RoomRules } from '@axe/domain/tabletop/room-rules';
import { ZoneReachTerms } from '@axe/domain/tabletop/zone/zone-queries';

/** What the table does with the ground a piece of this standing stands on. */
function passageModeOf(rules: RoomRules, relation: PieceRelation): PiecePassageMode {
  if (relation === 'same') return rules.samePartyPassage;
  return relation === 'other' ? rules.otherPartyPassage : rules.noPartyPassage;
}

/**
 * What a cell costs where nothing is painted on it and nobody is holding it.
 *
 * Handed over even when there is nothing to charge for, since the search counts in steps and
 * would otherwise take its own default of one step - half a cell - for plain ground.
 */
const PLAIN_GOING = () => STEPS_PER_CELL;

export interface MoveRangeView {
  characterIdentifier: string;
  grid: CellGrid;
  cells: CellBits;
  /** The cells of it come to on each level, the ground first, where something hangs over the board; missing on a board of one. */
  onLevels?: readonly CellBits[] | null;
  /** The ground the enemies hold, which is why the reach stops where it does. */
  held: CellBits | null;
  /** Whether the reach itself is drawn, or only the ground held against the piece. */
  showsReach: boolean;
}

/** What it takes to price a way somebody actually walked, kept from when the piece was lifted. */
export interface WalkTerms {
  /** How far it walks, in steps rather than in cells: a road is crossed in half a cell. */
  walk: number;
  blocked: CellBits;
  /** The same, for a piece that means to jump: height stops it no longer, sheer faces still do. */
  leapt: CellBits;
  /**
   * The sides between cells a block that lets nobody through shuts, walking or jumping, or none.
   * `options` already refuses a step across them; this is for a way worked out without its prices.
   */
  walls?: CellWalls | null;
  options: ReachOptions;
}

/**
 * Everything a walk is worked out from, for anyone who wants to work out a different one.
 *
 * What it holds is counted in steps, two to the cell, and so is everything `costOf` answers.
 */
export interface ReachTerms extends WalkTerms {
  grid: CellGrid;
  start: number;
  cells: CellBits;
  /** The cells of it come to on each level (see {@link MoveRangeView.onLevels}). */
  onLevels?: readonly CellBits[] | null;
  /**
   * The same reach for a piece that means to jump.
   *
   * Worked out when it is asked for rather than alongside the other: every piece the room is
   * watching move has its reach drawn afresh on every redraw, and most of them are walking.
   */
  leaptCells: () => CellBits;
}

/** A reach as it was worked out: what is drawn, what it was walked under, and where it set out from. */
export interface BuiltReach {
  view: MoveRangeView;
  terms: WalkTerms;
  start: number;
}

/** What a reach is worked out from, once the board has been read. */
export interface ReachInputs {
  readonly character: GameCharacter;
  readonly table: GameTable;
  readonly rules: RoomRules;
  readonly grid: CellGrid;
  /** The cell the piece sets out from. */
  readonly start: number;
  /** How far it may go, in whole cells, by the kind of move it makes. */
  readonly walk: number;
  /** What the zones make of the move; null where they say nothing of this piece. */
  readonly zones: ZoneReachTerms | null;
  /**
   * The ground the terrain closes to a walk and to a jump, the reach's own to write over, and the
   * sides between cells it shuts to both, or null where it shuts none.
   */
  readonly closed: { readonly blocked: CellBits; readonly leapt: CellBits; readonly walls?: CellWalls | null };
  /** How high the ground stands under every cell. */
  readonly heights: Float64Array;
  /** How high the ground the piece sets out from stands. */
  readonly standingPx: number;
  /**
   * How high the table's raised ground stands under every cell, blocks left out, or null where it is
   * flat: a step from one cell to the next is shut where the ground rises or drops more than a cell.
   */
  readonly groundHeights?: Float64Array | null;
  /**
   * The levels of a board something hangs over to be walked over and under, and how high over the board the piece
   * stands, which is in table pixels; null for a board of one level.
   */
  readonly decks?: {
    readonly levels: DeckLevels;
    readonly standingOverPx: number;
    /** Which storey a piece on the board stands on. */
    storeyOf(piece: GameCharacter): number;
  } | null;
  /** The pieces the person moving can see, the piece itself among them. */
  readonly standing: readonly GameCharacter[];
  /** Those of them whose ground stands in the piece's way. */
  readonly inTheWay: readonly GameCharacter[];
  readonly allied: PartyAlliance;
  /** Whether it is told of a storey over the ground, where nothing painted on that is anything to a walk. */
  readonly isOverGround?: true;
  /** What the ground charges, cell by cell; asked only of a piece that pays for the ground. */
  readonly dearGround: () => Float64Array | null;
}

/**
 * The ground somebody else stands on as it is in the way of a piece: shut to it, dear to cross, or
 * ground it walks over without being able to stop on.
 */
export function piecePassageOf(
  grid: CellGrid,
  character: GameCharacter,
  inTheWay: readonly GameCharacter[],
  rules: RoomRules,
  allied: PartyAlliance
): PassageCells {
  return passageCells(
    grid,
    inTheWay,
    character,
    (relation) => passageModeOf(rules, relation),
    rules.sizeSlipsPast,
    allied
  );
}

/** How a piece goes about on one storey of a board: what it goes round there, and what it is charged, halted and kept from ending on by. */
interface Going {
  /** What a walk goes round there, and what a jump does. */
  readonly blocked: CellBits;
  readonly leapt: CellBits;
  readonly walls: CellWalls | null;
  readonly held: CellBits | null;
  costOf(cell: number, from: number): number;
  readonly stopsAt?: (cell: number) => boolean;
  readonly restsAt?: (cell: number) => boolean;
}

/** Works out how a piece goes about where whatever is told of in `inputs` stands: on the ground, or on a storey over it with what is there alone. */
function goingAbout(inputs: ReachInputs): Going {
  const { character, table, rules, grid, zones, closed, standing, allied } = inputs;
  const going = moveModeTermsOf(character.moveMode);
  let blocked = closed.blocked;
  // Only the terrain differs between walking and jumping; everything else stands in the way
  // of both, so it is gathered once and laid over each of them.
  const leapt = closed.leapt;
  openStandableTops(blocked, leapt, inputs);
  const passage = piecePassageOf(grid, character, inputs.inTheWay, rules, allied);
  const otherwise = groundInTheWay(inputs, passage);

  // What the ground itself charges, which is owed by whoever enters it whatever else is
  // happening on the board.
  // A piece over the ground owes the ground nothing: a bog is no harder to cross than a
  // floor when the feet are not in it.
  const dear = going.paysGround ? inputs.dearGround() : null;

  const mode = rules.zocMode;
  const ground = mode === 'none' ? null : heldGroundAround(grid, character, standing, rules, allied);
  const held = ground?.held ?? null;
  if (held && mode === 'block') otherwise.or(held);
  blocked.or(otherwise);
  leapt.or(otherwise);
  // What stops a jump is what stops a piece that goes over things rather than round them.
  if (going.clears) blocked = leapt;
  const fights = rules.breakOutMode === 'free' ? null : (ground?.fights ?? null);
  const squeezed = foldTooNarrow(inputs, blocked);
  const priced = pricing({ inputs, going, dear, passage, held, fights, squeezed });

  // A piece that goes over what is in its way goes over a cliff of the ground as well, and where the
  // board has levels, those say what is a step from what, cliffs of the ground and all.
  const cliffs = inputs.groundHeights && !going.clears && !inputs.decks ? inputs.groundHeights : null;
  const noStop = passage.noStop.isEmpty ? null : passage.noStop;
  const walls = closed.walls && !closed.walls.isEmpty ? closed.walls : null;
  const stepped = cliffs
    ? (index: number, from: number) =>
        isWalkableStep(cliffs[index], cliffs[from], table.gridSize) ? priced(index, from) : Number.POSITIVE_INFINITY
    : priced;
  return {
    ...{ blocked, leapt, walls, held },
    costOf: walls
      ? (index, from) => (crossesWall(grid, walls, from, index) ? Number.POSITIVE_INFINITY : stepped(index, from))
      : stepped,
    stopsAt: stopsWhere(held && mode === 'stop' ? held : null, zones?.stops ?? null),
    // Where a wide piece may stand is settled by what it may enter at all, above; what is
    // left here is ground somebody else is holding, which is crossed but not stopped on.
    restsAt: noStop ? (index) => !noStop.get(index) : undefined,
  };
}

/** What a reach is worked out from on one storey alone: what is built there, and those standing there. */
function inputsOn(inputs: ReachInputs, storey: number): ReachInputs {
  const { decks, grid, standing, inTheWay } = inputs;
  if (!decks || decks.levels.storeys.size < 1) return inputs;
  const isThere = (piece: GameCharacter) => decks.storeyOf(piece) === storey;
  const there = { standing: standing.filter(isThere), inTheWay: inTheWay.filter(isThere) };
  const built = decks.levels.storeys.get(storey);
  if (!built) return { ...inputs, ...there };
  // Past the edge of its floor there is nothing of a storey for a wide piece to stand on.
  const blocked = built.blocked.copy();
  for (let cell = 0; cell < cellCount(grid); cell++) if (!isFloorOf(decks.levels, cell, storey)) blocked.set(cell);
  return {
    ...inputs,
    ...there,
    ...{ zones: null, isOverGround: true, dearGround: () => null },
    closed: { blocked, leapt: blocked.copy(), walls: built.walls },
  };
}

function isFloorOf(levels: DeckLevels, cell: number, storey: number): boolean {
  for (let level = 1; level < levels.count; level++) if (levels.storeyOn(cell, level) === storey) return true;
  return false;
}

/** Works out a piece's reach from what was read of the board, and what it was walked under. */
export function buildReach(inputs: ReachInputs): BuiltReach {
  const { character, rules, grid, start, walk } = inputs;
  const { clears } = moveModeTermsOf(character.moveMode);
  const { blocked, leapt, walls, held, costOf, stopsAt, restsAt } = goingAbout(inputsOn(inputs, 1));

  // Everything the search is handed is in steps rather than in cells, since a road is
  // crossed in half of one. Prices are worked out in cells, the way a table talks about
  // them, and turned at the last moment.
  const decks = clears ? null : inputs.decks;
  const levels = decks ? walkLevelsOf(decks.levels, start, decks.standingOverPx, storeyGoingOf(inputs)) : undefined;
  const options: ReachOptions = { diagonals: rules.diagonalMove, costOf, stopsAt, restsAt, levels };
  const steps = stepsFor(walk);
  const onLevels = levels ? Array.from({ length: levels.count }, () => new CellBits(cellCount(grid))) : null;
  const cells = reachableCells(grid, start, steps, (index) => blocked.get(index), {
    ...options,
    ...(onLevels && { reachedOn: (cell: number, level: number) => onLevels[level].set(cell) }),
  });
  return {
    view: { characterIdentifier: character.identifier, grid, cells, onLevels, held, showsReach: true },
    terms: { walk: steps, blocked, leapt, walls, options },
    start,
  };
}

/** How a piece goes about on the storeys over the ground, each with what is there alone; undefined where there are none. */
function storeyGoingOf(inputs: ReachInputs): StoreyGoing | undefined {
  const levels = inputs.decks?.levels;
  if (!levels || levels.storeys.size < 1) return undefined;
  const known = new Map<number, Going>();
  const on = (cell: number, level: number): Going => {
    const storey = levels.storeyOn(cell, level);
    const going = known.get(storey) ?? goingAbout(inputsOn(inputs, storey));
    known.set(storey, going);
    return going;
  };
  return {
    isOver: (cell, level) => levels.storeyOn(cell, level) > 1,
    costOf: (cell, from, level) => {
      const { blocked, costOf } = on(cell, level);
      return blocked.get(cell) ? Number.POSITIVE_INFINITY : costOf(cell, from);
    },
    stopsAt: (cell, level) => on(cell, level).stopsAt?.(cell) ?? false,
    restsAt: (cell, level) => on(cell, level).restsAt?.(cell) ?? true,
  };
}

/** The levels of a board as a walk goes over them that sets out from a cell, standing at a height over the board. */
function walkLevelsOf(
  decks: DeckLevels,
  start: number,
  standingOverPx: number,
  storeys: StoreyGoing | undefined
): WalkLevels {
  return {
    count: decks.count,
    start: decks.levelNear(start, standingOverPx),
    onto: (cell, from, level) => decks.onto(cell, from, level),
    ...(storeys && { storeys }),
  };
}

/**
 * Opens the blocks a piece can step onto: the tops of the blocks it is already standing on, and
 * anything within a cell of them, up or down. A wall is only a wall to somebody it rises over, and
 * a face too sheer to be stood on is the one thing a step does not answer.
 */
function openStandableTops(blocked: CellBits, leapt: CellBits, inputs: ReachInputs): void {
  const { heights, standingPx, table } = inputs;
  if (inputs.isOverGround) return;
  for (let cell = 0; cell < heights.length; cell++) {
    if (!blocked.get(cell)) continue;
    if (leapt.get(cell)) continue;
    if (!isWalkableStep(heights[cell], standingPx, table.gridSize)) continue;
    blocked.unset(cell);
  }
}

/** What stands in the way of a walk and a jump alike: painted blocks, the zones' ground and the pieces that shut their ground. */
function groundInTheWay(inputs: ReachInputs, passage: PassageCells): CellBits {
  const { grid, table, zones } = inputs;
  const otherwise = new CellBits(cellCount(grid));
  const painted = inputs.isOverGround ? null : moveBlockMapOn(table)?.read(grid);
  if (painted) otherwise.or(painted);
  if (zones?.blocked) otherwise.or(zones.blocked);
  otherwise.or(passage.blocked);
  return otherwise;
}

/**
 * Shuts to a wide piece the cells it could not stand on, and says which it reaches only folded up.
 *
 * A wide piece is answered for the cell its middle would be over, so where every cell it covers has
 * to be clear is asked here rather than by the search, which knows of one cell at a time: a golem
 * three across would otherwise thread a one-cell doorway and come out the far side of it. Folding
 * through a gap too small, the piece stands there as though it were a size smaller; a piece two
 * cells across folds down to one, which any clear cell holds, so there is nothing left to ask and
 * the answer is yes. Worked out in full before any of it is written down, since each answer is read
 * off the ground as it stands: folding the too-narrow cells into `blocked` changes what `fits` and
 * `tight` answer, as both read that set as it stands rather than as it stood.
 */
function foldTooNarrow(inputs: ReachInputs, blocked: CellBits): CellBits | null {
  const { grid, character, table, rules } = inputs;
  const fits = pieceFitsOn(grid, character, table.gridSize, blocked);
  const tight =
    fits && rules.squeezes
      ? (pieceFitsOn(grid, character, table.gridSize, blocked, Math.round(character.size) - 1) ?? (() => true))
      : null;
  const squeezed = tight ? new CellBits(cellCount(grid)) : null;
  if (!fits) return squeezed;
  const total = cellCount(grid);
  const tooNarrow = new CellBits(total);
  for (let cell = 0; cell < total; cell++) {
    if (blocked.get(cell) || fits(cell)) continue;
    if (tight?.(cell) ?? false) {
      squeezed?.set(cell);
      continue;
    }
    tooNarrow.set(cell);
  }
  blocked.or(tooNarrow);
  return squeezed;
}

/** What a step is priced by: what the ground, the mode, the pieces in the way and the fights charge. */
interface PricingTerms {
  inputs: ReachInputs;
  going: MoveModeTerms;
  dear: Float64Array | null;
  passage: PassageCells;
  held: CellBits | null;
  fights: Fights | null;
  squeezed: CellBits | null;
}

/**
 * What a step into a cell costs, in steps: plain going where nothing charges, else the ground's
 * price with the mode's toll, the squeeze, the crossing, the held ground and the fight left added.
 */
function pricing({
  inputs,
  going,
  dear,
  passage,
  held,
  fights,
  squeezed,
}: PricingTerms): (index: number, from: number) => number {
  const { rules } = inputs;
  const mode = rules.zocMode;
  const extra = Math.max(0, Math.floor(rules.zocExtraCost));
  const flat = Math.max(0, Math.floor(rules.breakOutCost));
  const crossing = passage.costly.isEmpty ? 0 : Math.max(0, Math.floor(rules.piecePassageCost));
  const charges =
    dear !== null ||
    going.toll > 0 ||
    crossing > 0 ||
    squeezed !== null ||
    (held !== null && mode === 'cost') ||
    fights !== null;
  if (!charges) return PLAIN_GOING;
  return (index, from) => {
    let price = 1 + going.toll + (dear ? dear[index] : 0);
    // Squeezing costs the step again, which is what makes a gap worth going round.
    if (squeezed?.get(index)) price += 1;
    if (crossing > 0 && passage.costly.get(index)) price += crossing;
    if (held && mode === 'cost' && held.get(index)) price += extra;
    if (fights && leavesFight(fights, from, index)) {
      price += breakOutToll(rules.breakOutMode, fights.prices[from], flat);
    }
    return stepsFor(price);
  };
}

/**
 * The ground the enemies on the board hold against this piece.
 *
 * Only the ones the person moving can see hold any, which is what it is handed: a range with
 * a bite taken out of it where nobody is standing tells the table there is something in the
 * dark there, which is the one thing the fog is for.
 *
 * Where the table holds a fight as one place rather than as pairs, the whole of the fight
 * this piece is in holds it, allies and all, and getting out of it costs what the two sides
 * come to when they are weighed against one another. A side that outweighs the other walks
 * away as though the fight were not there, which is the whole of what breaking through is.
 */
function heldGroundAround(
  grid: CellGrid,
  mover: GameCharacter,
  seen: readonly GameCharacter[],
  rules: RoomRules,
  allied: PartyAlliance
): HeldGround | null {
  const cutsCorners = allowsDiagonal(rules.diagonalMove);
  const foes = seen.filter((piece) => isHostileTo(piece, mover, rules.hostilityBy, allied));
  if (!rules.zocEngages) {
    const held = zoneOfControl(grid, foes, rules.zocRange, cutsCorners);
    return held.isEmpty ? null : { held, fights: null };
  }
  if (foes.length < 1) return null;

  const caught = engagementOf(engagementsOn(grid, seen, cutsCorners, rules.hostilityBy, allied), mover);
  const held = zoneOfControl(grid, holdersOf(mover, foes, caught), rules.zocRange, cutsCorners);
  const fights = fightsByCell(grid, mover, seen, rules.engagementCountsSize, cutsCorners, rules.hostilityBy, allied);
  return { held: held.isEmpty ? null : held, fights };
}

/** The ground held against a piece, and the fights it would have to walk out of to get anywhere. */
interface HeldGround {
  held: CellBits | null;
  fights: Fights | null;
}

/**
 * Who holds ground against the piece being moved.
 *
 * The fight it is in holds it whole, so the pieces on its own side are in the reckoning too:
 * standing among friends is standing in the thick of it, not standing clear.
 */
function holdersOf(mover: GameCharacter, foes: readonly GameCharacter[], caught: Engagement | null): GameCharacter[] {
  const holding = new Map<string, GameCharacter>();
  for (const piece of foes) holding.set(piece.identifier, piece);
  for (const piece of caught?.members ?? []) holding.set(piece.identifier, piece);
  holding.delete(mover.identifier);
  return [...holding.values()];
}

/** The cells a walk ends on: ground an enemy holds, where the table stops a piece there, and zones that hold it. */
function stopsWhere(held: CellBits | null, zones: CellBits | null): ((index: number) => boolean) | undefined {
  if (!held && !zones) return undefined;
  return (index) => (held?.get(index) ?? false) || (zones?.get(index) ?? false);
}

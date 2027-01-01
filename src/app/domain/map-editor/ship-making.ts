import { stepsOfFlight } from '@axe/domain/map-editor/block-stairs';
import { doorAcross, doorLook } from '@axe/domain/map-editor/doors';
import { type Fitter, roomFitted } from '@axe/domain/map-editor/room-fitting';
import { wallOfStyle, wallsOver } from '@axe/domain/map-editor/room-making';
import { type RoomStyle, roomStyleOf } from '@axe/domain/map-editor/room-styles';
import { builtKindOf, builtOn, type CellBox, roomAt, wayThrough } from '@axe/domain/map-editor/rooms';
import type { FillStyle } from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { type OnShip, ShipHull } from '@axe/domain/map-editor/ship-hull';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { wallDressed } from '@axe/domain/map-editor/thing-look';
import type { TextureId } from '@axe/domain/media/texture-catalog';
import { type Side, TURN_TO_FACE } from '@axe/domain/tabletop/cell-steps';
import { type PlaceableModel, placeableModelOf } from '@axe/domain/tabletop/placeable-models';

/** A ship as it was asked for: over which cells, where its bow looks, whether it is built below its deck as well, and whether anything is set out in it. */
export interface ShipPlan {
  readonly box: CellBox;
  readonly bow: Side;
  readonly hasHold: boolean;
  readonly isFitted: boolean;
  readonly seed: number;
}

/** What building a ship needs of whoever asks for it, besides what fitting its rooms out does. */
export interface Shipwright extends Fitter {
  readonly nameOfModel: (model: PlaceableModel) => string;
  /** What the stairs from deck to deck are called, and the picture of what they are made of, with how many cells it spans. */
  readonly stairs: { readonly name: string; readonly picture: string; readonly tileCells: number };
}

/** One deck of a ship: what stands on it, and what each of its cells is laid with. */
export interface ShipDeck {
  readonly things: readonly SceneThing[];
  readonly floors: ReadonlyMap<number, FillStyle>;
}

/** A ship built: its decks from the lowest up, and all the cells it is over. */
export interface ShipLaid {
  readonly decks: readonly ShipDeck[];
  readonly cells: ReadonlySet<number>;
}

/** The least a ship may be, in cells: how long, and how far across. */
export const LEAST_SHIP = { long: 13, across: 5 } as const;
/** How long a ship has to be for a forecastle, and for a third mast. */
const FORECASTLE_FROM = 17;
const THREE_MASTS_FROM = 20;
/** How tall a deck of a ship is, and how high the bulwark round an open one stands, in cells. */
export const DECK_CELLS = 1.5;
const BULWARK = 0.75;
/**
 * How far from the line of a bulwark to the middle of the stairs beside it at least, how far from that the middle of a cell
 * they go over may lie, how wide they are, and how far they go along, in cells.
 */
const LANE = 0.66;
const LANE_HALF = 0.4;
const STAIR_WIDE = 0.9;
const STAIR_LONG = 2;
/** How far the side of a mast is from its middle, in cells. */
const MAST_ROUND = 0.15;
/** How far outside the line of the side an anchor is slung, and how far under the deck its foot hangs, in cells. */
const ANCHOR_OUT = 0.25;
const ANCHOR_UNDER = 0.88;
/** How far apart the sides of a ship are at least for gratings to lie between the guns run out to both, in cells. */
const GRATED_FROM = 5;
/** How much room a gun takes to either side of its port, in cells. */
const GUN_HALF = 0.55;
/** How far a door, or the head of a stair, lies from the line of the wall it is at, in cells. */
const PAST_WALL = 0.5;

const INSIDE: TextureId = 'ship_planks';
const OPEN_DECK: TextureId = 'deck_planks';

/** How a box is to be turned round for a ship to lie along it: with its bow to the side the hand went to. */
export function bowToward(from: { x: number; y: number }, to: { x: number; y: number }, box: CellBox): Side {
  if (box.width >= box.height) return to.x >= from.x ? 'e' : 'w';
  return to.y >= from.y ? 's' : 'n';
}

/** Whether there is room in a box for a ship whose bow looks to a side. */
export function isRoomForShip({ width, height }: CellBox, bow: Side): boolean {
  const [long, across] = bow === 'e' || bow === 'w' ? [width, height] : [height, width];
  return long >= LEAST_SHIP.long && across >= LEAST_SHIP.across;
}

const ACROSS_FROM: Readonly<Record<Side, Side>> = { n: 's', s: 'n', e: 'w', w: 'e' };
const TO_STARBOARD: Readonly<Record<Side, Side>> = { n: 'e', e: 's', s: 'w', w: 'n' };

/** Where things are set out on a ship, one after another, deck by deck. */
class Fitting {
  readonly hull: ShipHull;
  readonly style = roomStyleOf('sailingShip');
  /** Where the cabin under the quarterdeck ends and the forecastle begins, in cells along; past the bow where there is none. */
  readonly cabinTo: number;
  readonly castleFrom: number;
  readonly sides: { readonly port: number; readonly starboard: number };
  readonly middle: number;

  constructor(
    readonly plan: ShipPlan,
    readonly wright: Shipwright
  ) {
    this.hull = new ShipHull(plan.box, plan.bow, wright.grid);
    const { long, shoulder } = this.hull;
    this.cabinTo = Math.min(7, Math.max(3, Math.round(long * 0.27)));
    this.castleFrom = long >= FORECASTLE_FROM ? Math.max(this.cabinTo + 6, shoulder - 2) : long;
    this.sides = this.hull.sides();
    this.middle = (this.sides.port + this.sides.starboard) / 2;
  }

  get hasCastle(): boolean {
    return this.castleFrom < this.hull.long;
  }

  /** How far along the line of the wall across so many cells from the stern runs. */
  lineAt(along: number): number {
    const places = this.hull.acrossAt(along).map((cell) => this.hull.onShip(cell).u);
    return places.reduce((sum, u) => sum + u, 0) / places.length;
  }

  /**
   * How far across the stairs beside a wall across the ship lie to port and to starboard: close by the bulwark, and over
   * the middles of the cells they go along, for whoever goes from cell to cell to go up them.
   */
  lanesAt(along: number, toward: 1 | -1): { readonly port: number; readonly starboard: number } {
    const passed = [0, 1, 2].map((step) =>
      this.hull.acrossAt(along + step * toward).map((cell) => this.hull.onShip(cell).v)
    );
    const { port, starboard } = this.sides;
    const most = (from: (v: number) => number) => Math.max(...passed.map((row) => Math.min(...row.map(from))));
    return {
      port: port + Math.max(LANE, most((v) => v - port) - LANE_HALF),
      starboard: starboard - Math.max(LANE, most((v) => starboard - v) - LANE_HALF),
    };
  }

  /** The cells of its side and within it that lie so far along. */
  cellsBetween(from: number, to: number): number[] {
    return [...this.hull.side, ...this.hull.within].filter((cell) => {
      const along = this.hull.alongOf(cell);
      return along >= from && along <= to;
    });
  }

  /** A bundled model standing at a place, looking to a side of the ship. */
  put(model: string, at: OnShip, looks: 'bow' | 'stern' | 'starboard' | 'port' = 'bow', lift = 0): SceneThing[] {
    const made = placeableModelOf(model);
    if (!made) return [];
    const { bow } = this.plan;
    const side = { bow, stern: ACROSS_FROM[bow], starboard: TO_STARBOARD[bow], port: ACROSS_FROM[TO_STARBOARD[bow]] };
    const thing = bundledThing(made, this.wright.nameOfModel(made));
    return [
      {
        ...thing,
        id: this.wright.newId(),
        ...this.hull.spotAt(at),
        turn: TURN_TO_FACE[side[looks]],
        lift,
        look: { ...thing.look, blocksClimb: false },
      },
    ];
  }

  /** Floors over cells of a deck, its boards running the length of the ship. */
  floors(cells: Iterable<number>, textureId: TextureId): Map<number, FillStyle> {
    const rotation = this.hull.ahead.y === 0 ? 0 : 90;
    return new Map([...cells].map((cell) => [cell, { type: 'texture', textureId, scale: 1, rotation } as const]));
  }

  /** The side of the ship over some of its cells, as tall as a deck. */
  walls(cells: Iterable<number>, height: number): SceneThing[] {
    return wallsOver(cells, wallOfStyle(this.style, this.wright, height), this.wright);
  }

  /** A bulwark, or a balustrade, over some cells: seen and shot over, and walked over by nobody. */
  rails(cells: Iterable<number>, wall: RoomStyle['wall'], ports: ReadonlySet<number> = new Set()): SceneThing[] {
    const all = [...cells];
    const look = {
      ...wallOfStyle({ ...this.style, wall }, this.wright, BULWARK),
      ...{ blocksSight: false, blocksLight: false },
    };
    const open = { ...wallDressed(look, 'port'), name: this.wright.nameOf('port') };
    const isPort = (cell: number) => ports.has(cell);
    return [
      ...wallsOver(
        all.filter((cell) => !isPort(cell)),
        look,
        this.wright
      ),
      ...wallsOver(all.filter(isPort), open, this.wright),
    ];
  }

  /** A wall across the ship from side to side, with doors hung in some of its cells. */
  bulkhead(along: number, height: number, doors: readonly number[]): SceneThing[] {
    const { wright, hull } = this;
    const cells = hull.acrossAt(along);
    const walls = this.walls(
      cells.filter((cell) => !doors.includes(cell)),
      height
    );
    const built = builtOn([...this.walls([...hull.side, ...cells], height)], wright.grid);
    const { door } = this.style;
    const look = doorLook(this.style, wright.nameOf('door'), height, wright.pictures.door(door));
    return [...walls, ...doors.map((cell) => doorAcross(cell, wayThrough(built, wright.grid, cell), look, wright))];
  }

  /** The cell of a wall across the ship nearest to so far across it. */
  cellAcross(along: number, v: number): number {
    const off = (cell: number) => Math.abs(this.hull.onShip(cell).v - v);
    return this.hull.acrossAt(along).reduce((best, cell) => (off(cell) < off(best) ? cell : best));
  }

  /** Stairs up a deck, from their foot toward the bow or the stern. */
  stairs(foot: OnShip, toward: 'bow' | 'stern', high: number): SceneThing[] {
    const { ahead } = this.hull;
    const sign = toward === 'bow' ? 1 : -1;
    const { stairs, newId } = this.wright;
    return stepsOfFlight(
      {
        foot: this.hull.spotAt(foot),
        way: { x: ahead.x * sign, y: ahead.y * sign },
        ...{ length: STAIR_LONG, width: STAIR_WIDE, low: 0, high },
      },
      { ...stairs, group: newId(), idOf: newId }
    );
  }

  /** What is kept in a room of the ship, as its style fits one of a kind out, with its windows and its lamps. */
  fitted(things: SceneThing[], along: number, kindId: string, height: number): SceneThing[] {
    const { wright, style, plan } = this;
    if (!plan.isFitted) return things;
    const inside = this.cellAcross(along, this.middle);
    const room = roomAt(builtOn(things, wright.grid), wright.grid, inside);
    const kind = style.kinds.find(({ id }) => id === kindId);
    return (room && kind && roomFitted(things, room, style, kind, height, plan.seed + along, wright)) ?? things;
  }
}

/** What stands on a ship told as set out there, for it to go where another is built in its place; its stairs, and what it is built of, as they are. */
function asFitting(thing: SceneThing): SceneThing {
  return thing.step || builtKindOf(thing) ? thing : { ...thing, fitting: true };
}

/** Where the masts of a ship stand along it, by what each is. */
function mastsOf(fitting: Fitting): {
  readonly main: number;
  readonly fore: number | null;
  readonly mizzen: number | null;
} {
  const { hull, cabinTo, castleFrom, hasCastle } = fitting;
  const cabin = fitting.lineAt(cabinTo);
  const stern = hull.sideAt(hull.acrossAt(1)[0]).u - 1;
  return {
    main: cabin + (hasCastle ? 1.5 : 3.2),
    fore: hasCastle ? fitting.lineAt(castleFrom) + 2.2 : null,
    mizzen: hull.long >= THREE_MASTS_FROM ? stern + 1.6 : null,
  };
}

/** The table of the captain, its chart laid out in the middle of what room there is between the seat under the windows and the door. */
function chartTableOf(fitting: Fitting): SceneThing[] {
  const { hull, cabinTo, middle, plan } = fitting;
  const [stern, cabin] = [hull.onShip(hull.acrossAt(1)[0]).u - 1, fitting.lineAt(cabinTo)];
  const from = mastsOf(fitting).mizzen ?? stern + 0.6;
  return plan.isFitted && cabin - from > 3.2
    ? fitting.put('prop_chartTable', { u: (from + cabin) / 2, v: middle })
    : [];
}

/** Hammocks slung along either side of the room at the bow, where it is wide enough for anyone to go by between. */
function berthsOf(fitting: Fitting): SceneThing[] {
  const { sides, middle, hasCastle, castleFrom, plan } = fitting;
  const half = (sides.starboard - sides.port) / 2;
  if (!hasCastle || !plan.isFitted || half < 2.4) return [];
  const u = fitting.lineAt(castleFrom) + 1.35;
  return [-1, 1].flatMap((side) =>
    fitting.put('prop_hammock', { u, v: middle + side * (half - 0.85) }, side < 0 ? 'starboard' : 'port')
  );
}

/** The deck for the guns, with the hold at the stern and berths at the bow. */
function gunDeckOf(fitting: Fitting, height: number): ShipDeck {
  const { hull, cabinTo, castleFrom, hasCastle, middle } = fitting;
  const ends = [Math.max(3, cabinTo - 1), ...(hasCastle ? [castleFrom] : [])];
  const masts = mastsOf(fitting);
  const poles = [masts.main, masts.fore, masts.mizzen].flatMap((u) =>
    u === null ? [] : fitting.put('prop_mastFoot', { u, v: middle })
  );
  const things = [
    ...fitting.walls(hull.side, height),
    ...ends.flatMap((along) => fitting.bulkhead(along, height, [fitting.cellAcross(along, middle)])),
    ...poles,
    ...berthsOf(fitting),
    ...fitting.stairs(ladderFoot(fitting), 'stern', height),
  ];
  const rooms: [number, string][] = [
    [1, 'hold'],
    [ends[0] + 1, 'gunDeck'],
    ...(hasCastle ? [[castleFrom + 1, 'berth'] as [number, string]] : []),
  ];
  const fitted = rooms.reduce((held, [along, kind]) => fitting.fitted(held, along, kind, height), things);
  return { things: fitted, floors: fitting.floors([...hull.side, ...hull.within], INSIDE) };
}

/** Where the stairs up from the deck below to the open one have their foot, past its gratings. */
function ladderFoot(fitting: Fitting): OnShip {
  return { u: gratingsOf(fitting).to + 0.3 + STAIR_LONG, v: fitting.middle };
}

/** Where the gratings over the main hatch lie along the open deck, and how many cells they go along. */
function gratingsOf(fitting: Fitting): { readonly from: number; readonly to: number; readonly count: number } {
  const from = mastsOf(fitting).main + 1.3;
  const past = fitting.hasCastle ? fitting.lineAt(fitting.castleFrom) - 1.9 : from + 4.6;
  const room = past - from - (fitting.plan.hasHold ? STAIR_LONG + 0.3 : 0);
  const isWide = fitting.sides.starboard - fitting.sides.port > GRATED_FROM;
  const count = isWide ? Math.max(0, Math.min(3, Math.floor(room / 2))) : 0;
  return { from, to: from + count * 2, count };
}

/** The open deck between the cabin at the stern and the forecastle, and the rooms under the decks over those. */
function mainDeckOf(fitting: Fitting, height: number): ShipDeck {
  const { hull, cabinTo, castleFrom, hasCastle, middle, plan } = fitting;
  const [cabin, castle] = [fitting.lineAt(cabinTo), hasCastle ? fitting.lineAt(castleFrom) : Infinity];
  const { port, starboard } = fitting.lanesAt(cabinTo, 1);
  const isOpen = (cell: number) => hull.alongOf(cell) > cabinTo && hull.alongOf(cell) < castleFrom;
  const open = [...hull.side].filter(isOpen);
  // A port to every other cell of the bulwark where no stairs stand before it.
  const ports = (['port', 'starboard'] as const).flatMap((side) => {
    const sign = side === 'port' ? -1 : 1;
    const to = Math.min(
      castle - (side === 'starboard' ? PAST_WALL + STAIR_LONG + GUN_HALF : GUN_HALF),
      hull.onShip(hull.acrossAt(hull.shoulder)[0]).u
    );
    return open
      .map((cell) => ({ cell, side, at: hull.sideAt(cell) }))
      .filter(
        ({ at }) => Math.sign(at.v - middle) === sign && at.u > cabin + PAST_WALL + STAIR_LONG + GUN_HALF && at.u < to
      )
      .sort((a, b) => a.at.u - b.at.u)
      .filter((_, at) => at % 2 === 0);
  });
  const isWide = starboard - port > 3.4;
  const castleDoors = hasCastle
    ? [...new Set((isWide ? [-1, 1] : [0]).map((off) => fitting.cellAcross(castleFrom, middle + off)))]
    : [];
  const masts = mastsOf(fitting);
  const gratings = gratingsOf(fitting);
  const poles = [
    ...fitting.put('prop_mastFurled', { u: masts.main, v: middle }),
    ...[masts.fore, masts.mizzen].flatMap((u) => (u === null ? [] : fitting.put('prop_mastFoot', { u, v: middle }))),
  ];
  const gun = placeableModelOf('prop_cannon')!;
  const fittings = [
    ...fitting.put('prop_pinRail', { u: masts.main + 0.75, v: middle }),
    ...Array.from({ length: gratings.count }, (_, at) =>
      fitting.put('prop_grating', { u: gratings.from + 1 + at * 2, v: middle })
    ).flat(),
    ...(hasCastle ? fitting.put('prop_capstan', { u: castle - 1.1, v: middle }) : []),
    ...shroudsAt(fitting, masts.main),
    ...ports.flatMap(({ side, at }) => {
      const inward = (gun.size / 2 - 0.06) * (side === 'port' ? 1 : -1);
      return fitting.put('prop_cannon', { u: at.u, v: at.v + inward }, side);
    }),
  ];
  const walls = [
    ...fitting.walls(
      [...hull.side].filter((cell) => !isOpen(cell)),
      height
    ),
    ...fitting.rails(open, 'ship_rail_wall', new Set(ports.map(({ cell }) => cell))),
    ...fitting.bulkhead(cabinTo, height, [fitting.cellAcross(cabinTo, middle)]),
    ...(hasCastle ? fitting.bulkhead(castleFrom, height, castleDoors) : []),
    ...[port, starboard].flatMap((v) => fitting.stairs({ u: cabin + PAST_WALL + STAIR_LONG, v }, 'stern', height)),
    ...(hasCastle
      ? fitting.stairs(
          { u: castle - PAST_WALL - STAIR_LONG, v: fitting.lanesAt(castleFrom, -1).starboard },
          'bow',
          height
        )
      : []),
  ];
  let things = [...walls, ...poles, ...berthsOf(fitting), ...chartTableOf(fitting)];
  things = fitting.fitted(things, 1, 'captain', height);
  if (hasCastle) things = fitting.fitted(things, castleFrom + 1, 'berth', height);
  const floors = new Map([
    ...fitting.floors([...hull.side, ...hull.within], INSIDE),
    ...fitting.floors(
      [...hull.side, ...hull.within].filter((cell) => isOpen(cell)),
      OPEN_DECK
    ),
  ]);
  const ahead = hasCastle ? [] : bowsprit(fitting);
  return { things: [...things, ...(plan.isFitted ? fittings : []), ...ahead], floors };
}

/** The ladders of rope from either side of a ship up to the top of a mast. */
function shroudsAt(fitting: Fitting, u: number, lift = BULWARK): SceneThing[] {
  const { sides, middle } = fitting;
  // From the rail right up to the mast, however far across the ship is.
  const reach = (sides.starboard - sides.port) / 2 - MAST_ROUND;
  return [
    ...fitting.put('prop_shrouds', { u: u + 0.1, v: middle - MAST_ROUND - reach / 2 }, 'port', lift),
    ...fitting.put('prop_shrouds', { u: u + 0.1, v: middle + MAST_ROUND + reach / 2 }, 'starboard', lift),
  ].map((thing) => ({ ...thing, depth: reach }));
}

function bowsprit(fitting: Fitting): SceneThing[] {
  const { hull, middle } = fitting;
  const made = placeableModelOf('prop_bowsprit');
  const tip = Math.max(...[...hull.side].map((cell) => hull.sideAt(cell).u));
  return made ? fitting.put('prop_bowsprit', { u: tip - 0.9 + made.size / 2, v: middle }) : [];
}

/** The decks over the cabin at the stern and over the forecastle, looked down from over a balustrade onto the open one. */
function highDecksOf(fitting: Fitting): ShipDeck {
  const { hull, cabinTo, castleFrom, hasCastle, middle, sides, plan } = fitting;
  const cabin = fitting.lineAt(cabinTo);
  const { port, starboard } = fitting.lanesAt(cabinTo, 1);
  const heads = [port, starboard].map((v) => fitting.cellAcross(cabinTo, v));
  const aft = [...hull.side].filter((cell) => hull.alongOf(cell) <= cabinTo);
  const fore = [...hull.side].filter((cell) => hull.alongOf(cell) >= castleFrom);
  const edge = hull.acrossAt(cabinTo).filter((cell) => !heads.includes(cell));
  const castleHead = hasCastle ? fitting.cellAcross(castleFrom, fitting.lanesAt(castleFrom, -1).starboard) : -1;
  const castleEdge = hasCastle ? hull.acrossAt(castleFrom).filter((cell) => cell !== castleHead) : [];
  const masts = mastsOf(fitting);
  const stern = Math.min(...aft.map((cell) => hull.sideAt(cell).u));
  const castle = hasCastle ? fitting.lineAt(castleFrom) : 0;
  const shoulder = hull.onShip(hull.acrossAt(hull.shoulder)[0]).u;
  const poles = [masts.fore, masts.mizzen].flatMap((u) =>
    u === null ? [] : fitting.put('prop_mastFurled', { u, v: middle })
  );
  const fittings = [
    ...fitting.put('prop_helm', { u: cabin - 1.3, v: middle }),
    ...[sides.port, sides.starboard].flatMap((v) =>
      fitting.put('prop_sternLantern', { u: stern, v }, 'stern', BULWARK)
    ),
    ...(hasCastle
      ? [
          ...fitting.put('prop_belfry', { u: castle + 0.45, v: middle }),
          ...fitting.put('prop_anchor', { u: shoulder, v: sides.port - ANCHOR_OUT }, 'port', -ANCHOR_UNDER),
          ...fitting.put('prop_anchor', { u: shoulder, v: sides.starboard + ANCHOR_OUT }, 'starboard', -ANCHOR_UNDER),
        ]
      : []),
  ];
  return {
    things: [
      ...fitting.rails([...aft, ...fore], 'ship_rail_wall'),
      ...fitting.rails([...edge, ...castleEdge], 'ship_baluster_wall'),
      ...poles,
      ...(hasCastle ? bowsprit(fitting) : []),
      ...(plan.isFitted ? fittings : []),
    ],
    floors: fitting.floors(
      [...fitting.cellsBetween(0, cabinTo), ...fitting.cellsBetween(castleFrom, hull.long)],
      OPEN_DECK
    ),
  };
}

/**
 * A ship built from its keel up as an old one that was sailed for plunder was: below, where it is wanted, a deck for the
 * guns; then the open deck, low between the cabin of its captain at the stern and the forecastle at the bow, its guns run
 * out to both sides; and the two decks over those, with the helm on the one and the bell on the other, stairs going up to
 * either. A short one has no forecastle. `heights` are how tall its decks are, from the lowest, where the storeys of the
 * map have them so already.
 */
export function shipLaid(plan: ShipPlan, wright: Shipwright, heights: readonly number[] = []): ShipLaid {
  const fitting = new Fitting(plan, wright);
  const aboard = ({ things, floors }: ShipDeck): ShipDeck => ({ floors, things: things.map(asFitting) });
  const tallAt = (deck: number) => heights[deck] ?? DECK_CELLS;
  const open = plan.hasHold ? 1 : 0;
  return {
    decks: [
      ...(plan.hasHold ? [gunDeckOf(fitting, tallAt(0))] : []),
      mainDeckOf(fitting, tallAt(open)),
      highDecksOf(fitting),
    ].map(aboard),
    cells: new Set([...fitting.hull.side, ...fitting.hull.within]),
  };
}

import { boundTo } from '@axe/domain/tabletop/move/piece-bonds';
import { distanceBetween, midpointOf, zoneCovers, ZonePoint, ZoneShape } from '@axe/domain/tabletop/zone/zone-geometry';
import { zoneLimitOf, ZoneRules, zoneSizeFor } from '@axe/domain/tabletop/zone/zone-rules';

/** A zone as it is held, read into plain values. */
export interface ZoneInput {
  readonly id: string;
  readonly centre: ZonePoint | null;
  readonly limit: number | null;
  readonly square: boolean;
  readonly forming: boolean;
}

/** A piece as the zones see it. */
export interface ZonePieceInput {
  readonly id: string;
  /** The middle of its token, in pixels. */
  readonly point: ZonePoint;
  /** The zone it says it is in, or empty. */
  readonly zone: string;
  readonly offField: boolean;
  /** How many bodies it counts as, one at least. */
  readonly count: number;
  /** Its side, or null for a piece on no side. */
  readonly side: string | null;
  /** Whether it is down and cannot act, which keeps it out of any zone wherever it lies. */
  readonly down?: boolean;
  /** Whether it is held fast where it stands, so a zone's centre moving off leaves it behind. */
  readonly held?: boolean;
  /** The piece holding on to it, whose zone it is in only while that piece is; empty for none. */
  readonly grabbedBy?: string;
  /** The piece it rides, whose zone it is in only while that piece is; empty for none. */
  readonly ridingOn?: string;
  /** Whether nobody can see it, which keeps it from being in a zone by standing in it alone. */
  readonly unseen?: boolean;
  /**
   * Whether its token has stayed where it was when it was last in the zone it says it is in, so that a
   * zone drawing back from it, or moving off, has not had it carried out.
   */
  readonly stayed?: boolean;
  /** Which storey of what is built on the table it stands on, counted from the ground up; the ground where left out. */
  readonly storey?: number;
}

export interface ZoneWorld {
  readonly zones: readonly ZoneInput[];
  readonly pieces: readonly ZonePieceInput[];
  readonly rules: ZoneRules;
  /** How many pixels make a metre on this table. */
  readonly pxPerMetre: number;
  /** Where a worked-out point is put on this table, as a grid puts it in the middle of a cell. */
  readonly snap?: (point: ZonePoint) => ZonePoint;
}

/** A zone as it stands after everything that follows from who is in it. */
export interface ZoneView {
  readonly id: string;
  readonly shape: ZoneShape;
  /** The bodies in it, counted as the pieces count themselves, which is what its size goes by. */
  readonly count: number;
  /**
   * Every body standing in it, those in it and those standing in it without being in it alike,
   * which is what its limit goes by.
   */
  readonly occupants: number;
  /** The most it may hold. */
  readonly limit: number;
  /** Whether more stand in it than its limit, those in it and those only standing in it alike. */
  readonly overflowing: boolean;
  readonly forming: boolean;
  /** The pieces in it, whose point is its centre. */
  readonly members: readonly string[];
  /** The pieces standing in it without being in it, each at its own point. */
  readonly inside: readonly string[];
  /** The bodies in it by side. */
  readonly sides: ReadonlyMap<string, number>;
  /** Which storey of what is built on the table it is on, as its pieces are; the ground where left out. */
  readonly storey?: number;
}

/** What has to be written for the held values to say what the state says. */
export interface ZoneWrites {
  readonly removeZones: readonly string[];
  readonly updateZones: readonly {
    readonly id: string;
    readonly centre: ZonePoint;
    readonly forming: boolean;
    /** The most it holds, null for as many as the size table allows: the lower of two zones joined. */
    readonly limit: number | null;
  }[];
  readonly setPieceZones: readonly { readonly id: string; readonly zone: string }[];
}

/** A piece that is in a zone from now on by standing in it. */
export interface ZoneEntry {
  readonly id: string;
  /** The zone it is in from now on. */
  readonly zone: string;
  /** The zone it says it is in, which it has left for this one; empty where it was in none. */
  readonly from: string;
  /** Whether it goes in with a piece it is bound to, riding it or held on to by it. */
  readonly bound: boolean;
}

export interface ZoneState {
  readonly zones: readonly ZoneView[];
  /** Pairs of zones whose ground meets without either taking in the other's centre. */
  readonly overlaps: readonly (readonly [string, string])[];
  readonly writes: ZoneWrites;
  /** The pieces in a zone by standing in it that do not say so yet, lowest identifier first. */
  readonly entries: readonly ZoneEntry[];
  /** The zone a piece is in, or null. */
  zoneOf(pieceId: string): ZoneView | null;
  /** The zones a piece stands in without being in them. */
  insideOf(pieceId: string): readonly ZoneView[];
  /** Where a piece is for every rule: the centre of its zone, or its own point. */
  pointOf(pieceId: string): ZonePoint | null;
  readonly isEmpty: boolean;
}

interface Working {
  id: string;
  centre: ZonePoint;
  limit: number | null;
  square: boolean;
  forming: boolean;
  members: string[];
  /** The zones that have joined into this one. */
  absorbed: string[];
  moved: boolean;
  formingChanged: boolean;
  limitChanged: boolean;
}

/** What every stage of the reckoning reads: the world, and the pieces and sizes as it asks for them. */
interface Reckoning {
  readonly world: ZoneWorld;
  readonly snap: (point: ZonePoint) => ZonePoint;
  readonly pieces: ReadonlyMap<string, ZonePieceInput>;
  /** A piece by its identifier, asked only of the identifiers in the world. */
  readonly pieceOf: (id: string) => ZonePieceInput;
  /** The bodies in a zone, counted as the pieces count themselves. */
  readonly countOf: (zone: Working) => number;
  /** The ground a zone covers for this many bodies, by the table's sizes. */
  readonly shapeOf: (zone: Working, count?: number) => ZoneShape;
  /** The piece a piece is bound to, among those on the table and in the fight; empty for none. */
  readonly boundOf: (piece: ZonePieceInput) => string;
  /** The zones found to be over, in the order they were found. */
  readonly removeZones: string[];
}

/** A token further than this outside its zone, in metres, has been carried out of it. */
const CARRIED_OUT_M = 1;

/** How far a centre may shift, in pixels, before the shift is worth writing. */
const MOVED_PX = 1e-3;

/**
 * Works out the zones on a table from what is held: who is in which, how big each is, which have
 * run into one another and which have ended.
 *
 * Computed the same on every peer from the same values, so whichever peer writes the result writes
 * the same thing:
 *
 * 1. A zone with no readable centre is no zone. A piece names a zone it is in only while that zone
 *    stands, while the piece is on the field, on a side and not down, and while its token is no
 *    further outside the zone than a metre; a token carried further than that has left, but one that
 *    has stayed where it was while the zone drew back from it has not.
 * 2. Zones are joined, lowest identifier first, while one's centre lies in the other: the one with
 *    the lower identifier stays, standing half way between the two, and takes in both sets of pieces
 *    but those held fast, which stay where the old centre was and are out of the zone.
 * 3. A piece bound to another, held on to by it or riding it, is in a zone only while the one it is
 *    bound to is, so a piece that leaves takes those bound to it out as well. A piece off the table
 *    or out of the fight binds nothing.
 * 4. A zone left with fewer than two sides in it is over, and its pieces are out of it.
 * 5. Where the room has it so, a piece standing in a zone is in it, and a zone that grows by it takes
 *    in whoever it then covers, 2 to 4 told again each time until nobody more is taken in (see
 *    {@link takeInStanding}).
 * 6. Every other piece standing in a zone is inside it without being in it.
 *
 * Where there are pieces on several storeys of what is built on the table, each storey is told by itself: a floor lies
 * between a piece and a zone right over it, or under it. A zone is on the storey most of those that say they are in it
 * stand on, and one of them who went to another has left it.
 */
export function zoneStateOf(world: ZoneWorld): ZoneState {
  const storeys = [...new Set(world.pieces.map(storeyOf))].sort((a, b) => a - b);
  if (storeys.every((storey) => storey === 1)) return stateOnOneStorey(world);
  const storeyOfZone = new Map(world.zones.map(({ id }) => [id, storeyMostStandOn(id, world.pieces)]));
  const states = storeys.map((storey) => {
    const state = stateOnOneStorey({
      ...world,
      zones: world.zones.filter(({ id }) => storeyOfZone.get(id) === storey),
      pieces: world.pieces.filter((piece) => storeyOf(piece) === storey),
    });
    return storey === 1 ? state : { ...state, ...onStorey(state, storey) };
  });
  // One nobody says they are in is over, whatever storeys there are.
  const empty = world.zones.filter(({ id }) => !storeys.includes(storeyOfZone.get(id)!));
  const over = stateOnOneStorey({ ...world, zones: empty, pieces: [] });
  return together([...states, over]);
}

function storeyOf({ storey = 1 }: { readonly storey?: number }): number {
  return storey;
}

/** The storey most of the pieces stand on that say they are in a zone, the lower of two alike; the ground where none does. */
function storeyMostStandOn(zone: string, pieces: readonly ZonePieceInput[]): number {
  const counts = new Map<number, number>();
  for (const piece of pieces) {
    if (piece.zone === zone) counts.set(storeyOf(piece), (counts.get(storeyOf(piece)) ?? 0) + 1);
  }
  const [most] = [...counts].sort(([a, m], [b, n]) => n - m || a - b);
  return most?.[0] ?? 1;
}

/** The zones of a storey told as of it, wherever the state names them. */
function onStorey(state: ZoneState, storey: number): Pick<ZoneState, 'zones' | 'zoneOf' | 'insideOf'> {
  const told = new Map(state.zones.map((zone) => [zone.id, { ...zone, storey }]));
  const zoneOf = (pieceId: string) => told.get(state.zoneOf(pieceId)?.id ?? '') ?? null;
  return {
    zones: [...told.values()],
    zoneOf,
    insideOf: (pieceId) => state.insideOf(pieceId).map(({ id }) => told.get(id)!),
  };
}

/** The states of the storeys of a table as one. */
function together(states: readonly ZoneState[]): ZoneState {
  const first = <T>(ask: (state: ZoneState) => T | null): T | null => {
    for (const state of states) {
      const answer = ask(state);
      if (answer !== null) return answer;
    }
    return null;
  };
  return {
    zones: states.flatMap(({ zones }) => zones),
    overlaps: states.flatMap(({ overlaps }) => overlaps),
    writes: {
      removeZones: states.flatMap(({ writes }) => writes.removeZones).sort(compareIds),
      updateZones: states.flatMap(({ writes }) => writes.updateZones),
      setPieceZones: states.flatMap(({ writes }) => writes.setPieceZones).sort((a, b) => compareIds(a.id, b.id)),
    },
    entries: states.flatMap(({ entries }) => entries).sort((a, b) => compareIds(a.id, b.id)),
    zoneOf: (pieceId) => first((state) => state.zoneOf(pieceId)),
    insideOf: (pieceId) => states.flatMap((state) => state.insideOf(pieceId)),
    pointOf: (pieceId) => first((state) => state.pointOf(pieceId)),
    isEmpty: states.every(({ isEmpty }) => isEmpty),
  };
}

/** A state with no zones named but those of one storey of the table. */
export function zonesOnStorey(state: ZoneState, storey: number): ZoneState {
  return { ...state, zones: state.zones.filter((zone) => storeyOf(zone) === storey) };
}

/** The state of the zones and the pieces of one storey, as {@link zoneStateOf} tells it. */
function stateOnOneStorey(world: ZoneWorld): ZoneState {
  const reckoning = reckoningOf(world);
  const { pieces, removeZones } = reckoning;

  const working = readZones(reckoning);
  dropCarriedOut(working, reckoning);
  const takenIn = new Set<string>();
  do {
    joinZones(working, reckoning);
    dropUnbound(working, reckoning);
    endOneSided(working, reckoning);
  } while (takeInStanding(working, reckoning, takenIn));

  const pieceZone = pieceZonesOf(working);
  const views = viewsOf(working, reckoning);
  const insideByPiece = placeInside(views, reckoning, pieceZone);
  const setPieceZones = pieceZoneWrites(reckoning, pieceZone);
  const updateZones = zoneUpdateWrites(working, world);

  const viewById = new Map(views.map((view) => [view.id, view]));
  return {
    zones: views,
    overlaps: overlapsOf(views),
    writes: { removeZones: [...removeZones].sort(compareIds), updateZones, setPieceZones },
    entries: entriesOf(working, reckoning, takenIn),
    zoneOf: (pieceId) => viewById.get(pieceZone.get(pieceId) ?? '') ?? null,
    insideOf: (pieceId) => insideByPiece.get(pieceId) ?? [],
    pointOf: (pieceId) => {
      const zone = viewById.get(pieceZone.get(pieceId) ?? '');
      if (zone) return zone.shape.centre;
      return pieces.get(pieceId)?.point ?? null;
    },
    isEmpty: views.length < 1 && removeZones.length < 1 && setPieceZones.length < 1,
  };
}

function reckoningOf(world: ZoneWorld): Reckoning {
  const { rules, pxPerMetre } = world;
  const pieces = new Map(world.pieces.map((piece) => [piece.id, piece]));
  const pieceOf = (id: string): ZonePieceInput => pieces.get(id)!;
  const countOf = (zone: Working) => zone.members.reduce((sum, id) => sum + (pieces.get(id)?.count ?? 1), 0);
  const shapeOf = (zone: Working, count = countOf(zone)): ZoneShape => {
    const size = zoneSizeFor(rules.sizes, count);
    return {
      centre: zone.centre,
      square: zone.square,
      reach: (zone.square ? size.sideM / 2 : size.radiusM) * pxPerMetre,
    };
  };
  const binding = new Set(world.pieces.filter((piece) => !piece.offField).map((piece) => piece.id));
  return {
    world,
    snap: world.snap ?? ((point) => point),
    pieces,
    pieceOf,
    countOf,
    shapeOf,
    boundOf: (piece) => boundTo(piece, binding),
    removeZones: [],
  };
}

/** Whether a piece may be in a zone at all: on the field, on a side and not down. */
function mayBeIn(piece: ZonePieceInput): boolean {
  return !piece.offField && !piece.down && piece.side !== null;
}

/**
 * The zones with a centre, lowest identifier first, each with the pieces naming it that are on the
 * field, on a side and not down. A zone with no centre is over.
 */
function readZones({ world, removeZones }: Reckoning): Working[] {
  const working: Working[] = [];
  for (const zone of [...world.zones].sort((a, b) => compareIds(a.id, b.id))) {
    if (!zone.centre) {
      removeZones.push(zone.id);
      continue;
    }
    working.push({
      id: zone.id,
      centre: zone.centre,
      limit: zone.limit,
      square: zone.square,
      forming: zone.forming,
      members: [],
      absorbed: [],
      moved: false,
      formingChanged: false,
      limitChanged: false,
    });
  }
  const byId = new Map(working.map((zone) => [zone.id, zone]));
  for (const piece of [...world.pieces].sort((a, b) => compareIds(a.id, b.id))) {
    const zone = piece.zone.length > 0 ? byId.get(piece.zone) : undefined;
    if (zone && mayBeIn(piece)) zone.members.push(piece.id);
  }
  return working;
}

/**
 * Takes out of each zone the pieces whose token has been carried more than a metre outside it. One
 * whose token has stayed where it was has been carried nowhere, however far the zone drew back.
 */
function dropCarriedOut(working: Working[], { world, pieceOf, shapeOf }: Reckoning): void {
  for (const zone of working) {
    const shape = shapeOf(zone);
    const leeway = { ...shape, reach: shape.reach + CARRIED_OUT_M * world.pxPerMetre };
    zone.members = zone.members.filter((id) => pieceOf(id).stayed || zoneCovers(leeway, pieceOf(id).point));
  }
}

/**
 * Joins zones while one's centre lies in another, lowest identifier first: the one kept moves half
 * way to the other and takes in its pieces, those held fast left behind, and the other is over.
 */
function joinZones(working: Working[], { snap, pieceOf, shapeOf, removeZones }: Reckoning): void {
  let joined = true;
  while (joined) {
    joined = false;
    for (let i = 0; i < working.length && !joined; i++) {
      for (let j = i + 1; j < working.length && !joined; j++) {
        const keep = working[i];
        const other = working[j];
        if (!zoneCovers(shapeOf(keep), other.centre) && !zoneCovers(shapeOf(other), keep.centre)) continue;
        keep.centre = snap(midpointOf(keep.centre, other.centre));
        keep.moved = true;
        keep.members = [...keep.members, ...other.members].filter((id) => !pieceOf(id).held).sort(compareIds);
        if (keep.forming && !other.forming) {
          keep.forming = false;
          keep.formingChanged = true;
        }
        const limit = minimumOf(keep.limit, other.limit);
        if (limit !== keep.limit) keep.limitChanged = true;
        keep.limit = limit;
        keep.absorbed.push(other.id, ...other.absorbed);
        removeZones.push(other.id);
        working.splice(j, 1);
        joined = true;
      }
    }
  }
}

/** Takes out of each zone the pieces bound to one that is not in it, until none is left. */
function dropUnbound(working: Working[], { pieceOf, boundOf }: Reckoning): void {
  for (let dropped = true; dropped;) {
    dropped = false;
    for (const zone of working) {
      const kept = zone.members.filter((id) => {
        const bound = boundOf(pieceOf(id));
        return !bound || zone.members.includes(bound);
      });
      if (kept.length < zone.members.length) dropped = true;
      zone.members = kept;
    }
  }
}

/** Ends the zones with fewer than two sides in them, whose pieces are out of them. */
function endOneSided(working: Working[], { pieceOf, removeZones }: Reckoning): void {
  for (let i = working.length - 1; i >= 0; i--) {
    const sides = new Set(working[i].members.map((id) => pieceOf(id).side));
    if (sides.size >= 2) continue;
    removeZones.push(working[i].id);
    working.splice(i, 1);
  }
}

/**
 * Takes into the zones whoever stands in one without being in any, where the room has a piece in a zone
 * by standing in it, and answers whether anybody was taken in.
 *
 * One standing in several is taken into the one whose centre is nearest, the lowest identifier first
 * where two are as near. One off the field, down, on no side or unseen is left out, and one bound to
 * another is taken in only where that one is. Everybody is weighed against the zones as they were
 * before, so the order the pieces are read in changes nothing; whoever a zone covers once it has grown
 * by them is for the next time round. A piece taken in is let go of again only as a zone joins another
 * or ends, so the rounds run out: there are only so many pieces to take in, and zones to lose.
 */
function takeInStanding(working: Working[], reckoning: Reckoning, takenIn: Set<string>): boolean {
  const { world, shapeOf, boundOf } = reckoning;
  if (!world.rules.joinOnEnter || working.length < 1) return false;
  const zoneOf = new Map(working.flatMap((zone) => zone.members.map((id): [string, Working] => [id, zone])));
  const grounds = working.map((zone) => ({ zone, shape: shapeOf(zone) }));
  const joining: { readonly id: string; readonly zone: Working }[] = [];
  for (const piece of world.pieces) {
    if (zoneOf.has(piece.id) || !mayBeIn(piece) || piece.unseen) continue;
    const bound = boundOf(piece);
    const nearest = grounds
      .filter(({ zone, shape }) => (!bound || zoneOf.get(bound) === zone) && zoneCovers(shape, piece.point))
      .map(({ zone }) => ({ zone, away: distanceBetween(zone.centre, piece.point) }))
      .sort((a, b) => a.away - b.away)[0];
    if (nearest) joining.push({ id: piece.id, zone: nearest.zone });
  }
  for (const { id, zone } of joining) {
    zone.members = [...zone.members, id].sort(compareIds);
    takenIn.add(id);
  }
  return joining.length > 0;
}

/** The zone each piece is in, by the piece. */
function pieceZonesOf(working: readonly Working[]): Map<string, string> {
  return new Map(working.flatMap((zone) => zone.members.map((id): [string, string] => [id, zone.id])));
}

/**
 * The pieces in a zone by standing in it that say they are in none, or in another; one whose zone joined
 * into the one it is in was in it already.
 */
function entriesOf(
  working: readonly Working[],
  { world, pieceOf, boundOf }: Reckoning,
  takenIn: ReadonlySet<string>
): ZoneEntry[] {
  const held = new Set(world.zones.map((zone) => zone.id));
  return working
    .flatMap((zone) =>
      zone.members
        .filter((id) => takenIn.has(id))
        .map((id) => pieceOf(id))
        .filter((piece) => piece.zone !== zone.id && !zone.absorbed.includes(piece.zone))
        .map((piece) => ({
          id: piece.id,
          zone: zone.id,
          from: held.has(piece.zone) ? piece.zone : '',
          bound: boundOf(piece) !== '',
        }))
    )
    .sort((a, b) => compareIds(a.id, b.id));
}

/** The zones as they stand, before those only standing in them are counted. */
function viewsOf(standing: readonly Working[], { world, pieceOf, countOf, shapeOf }: Reckoning): ZoneView[] {
  return standing.map((zone) => {
    const count = countOf(zone);
    const limit = zone.limit ?? zoneLimitOf(world.rules.sizes);
    const sides = new Map<string, number>();
    for (const id of zone.members) {
      const side = pieceOf(id).side!;
      sides.set(side, (sides.get(side) ?? 0) + pieceOf(id).count);
    }
    return {
      id: zone.id,
      shape: shapeOf(zone, count),
      count,
      occupants: count,
      limit,
      overflowing: count > limit,
      forming: zone.forming,
      members: zone.members,
      inside: [],
      sides,
    };
  });
}

/**
 * Writes into each view the pieces standing in it without being in any zone, and counts them among
 * its occupants. The zones each such piece stands in, by piece.
 */
function placeInside(
  views: readonly ZoneView[],
  { world, pieceOf }: Reckoning,
  pieceZone: ReadonlyMap<string, string>
): Map<string, ZoneView[]> {
  const insideByPiece = new Map<string, ZoneView[]>();
  for (const piece of world.pieces) {
    if (pieceZone.has(piece.id) || piece.offField || piece.side === null) continue;
    for (const view of views) {
      if (!zoneCovers(view.shape, piece.point)) continue;
      (view.inside as string[]).push(piece.id);
      insideByPiece.set(piece.id, [...(insideByPiece.get(piece.id) ?? []), view]);
    }
  }
  for (const view of views) {
    (view.inside as string[]).sort(compareIds);
    const occupants = view.count + view.inside.reduce((sum, id) => sum + pieceOf(id).count, 0);
    Object.assign(view, { occupants, overflowing: occupants > view.limit });
  }
  return insideByPiece;
}

function overlapsOf(views: readonly ZoneView[]): [string, string][] {
  const overlaps: [string, string][] = [];
  for (let i = 0; i < views.length; i++) {
    for (let j = i + 1; j < views.length; j++) {
      if (shapesMeet(views[i].shape, views[j].shape)) overlaps.push([views[i].id, views[j].id]);
    }
  }
  return overlaps;
}

/** The pieces whose zone is not what they say it is, with what it should be. */
function pieceZoneWrites(
  { world, pieceOf }: Reckoning,
  pieceZone: ReadonlyMap<string, string>
): ZoneWrites['setPieceZones'] {
  return world.pieces
    .map((piece) => ({ id: piece.id, zone: pieceZone.get(piece.id) ?? '' }))
    .filter((change) => change.zone !== pieceOf(change.id).zone)
    .sort((a, b) => compareIds(a.id, b.id));
}

/** The standing zones whose forming, limit or centre has to be written. */
function zoneUpdateWrites(standing: readonly Working[], world: ZoneWorld): ZoneWrites['updateZones'] {
  return standing
    .filter(
      (zone) =>
        zone.formingChanged ||
        zone.limitChanged ||
        (zone.moved && distanceBetween(zone.centre, originalCentre(world, zone.id)) > MOVED_PX)
    )
    .map((zone) => ({ id: zone.id, centre: zone.centre, forming: zone.forming, limit: zone.limit }));
}

/** Whether a state asks for anything to be written. */
export function hasZoneWrites(writes: ZoneWrites): boolean {
  return writes.removeZones.length > 0 || writes.updateZones.length > 0 || writes.setPieceZones.length > 0;
}

/** Whether two zones' ground meets, edges included. */
export function shapesMeet(a: ZoneShape, b: ZoneShape): boolean {
  const dx = Math.abs(a.centre.x - b.centre.x);
  const dy = Math.abs(a.centre.y - b.centre.y);
  if (a.square && b.square) return dx <= a.reach + b.reach && dy <= a.reach + b.reach;
  if (!a.square && !b.square) return Math.hypot(dx, dy) <= a.reach + b.reach;
  const square = a.square ? a : b;
  const circle = a.square ? b : a;
  const nearestX = Math.max(-square.reach, Math.min(square.reach, circle.centre.x - square.centre.x));
  const nearestY = Math.max(-square.reach, Math.min(square.reach, circle.centre.y - square.centre.y));
  return (
    Math.hypot(circle.centre.x - square.centre.x - nearestX, circle.centre.y - square.centre.y - nearestY) <=
    circle.reach
  );
}

function originalCentre(world: ZoneWorld, id: string): ZonePoint {
  return world.zones.find((zone) => zone.id === id)?.centre ?? { x: Number.NaN, y: Number.NaN };
}

function minimumOf(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.min(a, b);
}

function compareIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

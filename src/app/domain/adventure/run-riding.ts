import { readRulesKey } from '@axe/domain/adventure/rules-key';
import type { RunCast } from '@axe/domain/adventure/run-board';
import type { GameCharacter } from '@axe/domain/character/game-character';
import type { Battle } from '@axe/domain/rules5e/battle';
import { leaderOf } from '@axe/domain/rules5e/mounted';
import { bears, isWillingToBear, mayLead, sitOn } from '@axe/domain/rules5e/riding';
import { type CellGrid, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { pieceCentreOffsetPx } from '@axe/domain/tabletop/move/piece-on-grid';
import { seatOf, writtenSeat } from '@axe/domain/tabletop/ride/ride-rules';

/** Those of an adventure whose pieces ride that of one of them on the table. */
export function aboard(cast: readonly RunCast[], { piece }: Pick<RunCast, 'piece'>): RunCast[] {
  return cast.filter((one) => mountPieceOf(cast, one)?.piece === piece);
}

/** Whom the piece of one of an adventure rides on the table, where that is one of the adventure. */
export function mountPieceOf(cast: readonly RunCast[], { piece }: Pick<RunCast, 'piece'>): RunCast | undefined {
  const mount = mountAmong(
    cast.map((one) => one.piece),
    piece
  );
  return mount && cast.find((one) => one.piece === mount);
}

/**
 * Has those of an adventure ride whom their pieces ride on the table: one whose piece was taken off its mount by hand
 * rides nobody any more, and one whose piece was put on another's rides that where the rules have it bear them, leading
 * it from in front where it may be led. Each is then where its mount is.
 */
export function seatRiders(cast: readonly RunCast[]): void {
  for (const one of cast) {
    const { fighter } = one;
    const mount = mountPieceOf(cast, one);
    if (mount && fighter.riding?.on !== mount.mark) fighter.riding = seatByHand(cast, one, mount);
    else if (!mount) fighter.riding = undefined;
    if (mount && fighter.riding) sitOn(fighter, mount.fighter);
  }
}

function seatByHand(
  cast: readonly RunCast[],
  { piece, fighter }: RunCast,
  mount: RunCast
): RunCast['fighter']['riding'] {
  if (!bears(mount.fighter, fighter) || !isWillingToBear(mount.fighter, fighter)) return undefined;
  const isLed = cast.some(({ fighter: { riding } }) => riding?.on === mount.mark && riding.leads);
  const leads = seatOf(piece.rideSeat) === 'rider' && !isLed && mayLead(mount.fighter, fighter);
  return { on: mount.mark, at: mount.fighter.at, ...(leads ? { leads: true as const } : {}) };
}

/** Stands a piece in the middle of the one it rides, whatever the two sizes, by cells so many pixels across. */
export function standOnMount({ piece }: Pick<RunCast, 'piece'>, mount: GameCharacter, cellPx: number): void {
  const off = pieceCentreOffsetPx(mount, cellPx) - pieceCentreOffsetPx(piece, cellPx);
  const { name, x, y } = mount.location;
  piece.location = { ...piece.location, name, x: x + off, y: y + off };
}

/** The cell a mount would stand on, were it moved as far as the piece of its rider has been moved off its back by hand. */
export function cellDraggedTo(grid: CellGrid, { piece }: Pick<RunCast, 'piece'>, mount: GameCharacter): number {
  const off = pieceCentreOffsetPx(mount, grid.sizePx) - pieceCentreOffsetPx(piece, grid.sizePx) - grid.sizePx / 2;
  return cellIndexAt(grid, piece.location.x - off, piece.location.y - off);
}

/** Puts a piece on the back of another, which is a mount for as long as it is ridden. */
export function putOnMount(rider: GameCharacter, mount: GameCharacter, leads: boolean): void {
  if (mount.mountable !== '1') mount.mountable = '1';
  rider.ridingOn = mount.identifier;
  sitWhere(rider, leads);
}

/** Takes a piece of an adventure off its mount, which is none any more with nobody on it, unless it is somebody's own. */
export function takeOffMount(cast: readonly RunCast[], one: RunCast): void {
  const mount = cast.find(({ piece }) => piece.identifier === one.piece.ridingOn);
  if (mount) one.piece.posZ = mount.piece.posZ;
  one.piece.ridingOn = '';
  one.piece.rideSeat = '';
  if (mount && isOfBooks(mount.piece) && aboard(cast, mount).length < 1) mount.piece.mountable = '';
}

/** Whether a piece is one of the books', which tell whether it bears a rider, and not a character of somebody's own. */
function isOfBooks({ rulesKey }: GameCharacter): boolean {
  const key = readRulesKey(rulesKey);
  return key !== null && !('own' in key);
}

/** Whether a piece of a party comes to another floor on the back of one that comes along. */
export function comesRiding(piece: GameCharacter, party: readonly GameCharacter[]): boolean {
  return mountAmong(party, piece) !== undefined;
}

/** Has those of a party who come to another floor ride on there, but whoever has left its mount behind. */
export function seatAnew(party: readonly GameCharacter[], cellPx: number): void {
  for (const piece of party) {
    const mount = mountAmong(party, piece);
    if (mount) standOnMount({ piece }, mount, cellPx);
    else if (piece.ridingOn && seatOf(piece.rideSeat) !== 'part') piece.ridingOn = piece.rideSeat = '';
  }
  for (const piece of party)
    if (isOfBooks(piece) && !party.some((one) => mountAmong(party, one) === piece)) piece.mountable = '';
}

function mountAmong(party: readonly GameCharacter[], { ridingOn, rideSeat }: GameCharacter): GameCharacter | undefined {
  if (!ridingOn || seatOf(rideSeat) === 'part') return undefined;
  return party.find((one) => one.identifier === ridingOn && one.mountable === '1');
}

/**
 * Has the pieces of those riding sit in front where they lead their mounts now, which act in their turns then, and be
 * borne along where they do not: whoever sits behind another keeps the turns of its own, as does a mount left to itself.
 * One who is gone from the board rides nobody any more.
 */
export function settleSeats(cast: readonly RunCast[], battle: Pick<Battle, 'fighters'>): void {
  for (const one of cast) {
    const { fighter } = one;
    if (!mountPieceOf(cast, one)) continue;
    if (fighter.gone) takeOffMount(cast, one);
    if (!fighter.riding) continue;
    sitWhere(one.piece, leaderOf(battle, { id: fighter.riding.on }) === fighter);
  }
}

function sitWhere(rider: GameCharacter, leads: boolean): void {
  const seat = writtenSeat(leads ? 'rider' : 'cargo');
  if ((rider.rideSeat || '') !== seat) rider.rideSeat = seat;
}

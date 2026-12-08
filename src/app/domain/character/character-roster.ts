import { sameList } from '@axe/core/util/same-list';
import type { BattleSide } from '@axe/domain/battle/battle-lineup';
import { sectionsBySide, type SideSection } from '@axe/domain/battle/side-sections';
import { type PieceGaugeNames, selectPieceGauges, shownGauge } from '@axe/domain/character/piece-gauge';
import type { DataElement } from '@axe/domain/data/data-element';

/** How many of a piece's bars its card shows: the first of those the piece shows over its head. */
export const ROSTER_GAUGE_LIMIT = 3;

/** How one piece stands for the list of the characters on the table, as one reader reads it. */
export interface RosterStanding {
  /** Whether the piece is out on the table, rather than in an inventory, the graveyard or put out of sight. */
  readonly onTable: boolean;
  /**
   * Whether the reader may be offered the piece by name: drawn for them through the dark, the fog and
   * stealth, and its name not kept from them, as `VisionService.mayBeNamed` answers.
   */
  readonly nameable: boolean;
  /** Whether the piece is hidden from the inventory, which only a reader shown what is hidden lists. */
  readonly hiddenFromInventory: boolean;
  /** The side of the fight the piece is taken as standing on, as the list of targets reads it; none for neither. */
  readonly side: BattleSide | null;
}

/** What of the reader the list turns on beyond what each piece's standing says. */
export interface RosterReader {
  /** Whether the reader is shown what is kept back from the players, as the game master is. */
  readonly seesHidden: boolean;
}

/** A bar of a card as the reader is shown it, the same as the bar over the piece. */
export type RosterGauge = ReturnType<typeof shownGauge>;

/** One character as the list draws it, and how it stands for the reader. */
export interface RosterCard<P> {
  readonly piece: P;
  readonly standing: RosterStanding;
  readonly name: string;
  /** The first letter of the name, drawn where the piece has no picture. */
  readonly initial: string;
  /** Where the picture the piece shows on the table is drawn from; empty for none. */
  readonly image: string;
  readonly gauges: readonly RosterGauge[];
}

/**
 * The bars a card shows for a piece: those the piece shows over its head, by its sheet's own say and
 * the room's names (see `selectPieceGauges`), whether or not this reader has the bars over the pieces
 * switched off, the first {@link ROSTER_GAUGE_LIMIT} of them. A piece whose sheet the reader may not
 * read has them full, striped and without numbers, as over its head (see `shownGauge`).
 */
export function rosterGaugesOf(
  detail: DataElement | null,
  roomNames: PieceGaugeNames,
  readable: boolean
): RosterGauge[] {
  return selectPieceGauges(detail, roomNames)
    .slice(0, ROSTER_GAUGE_LIMIT)
    .map((gauge) => shownGauge(gauge, readable));
}

/**
 * Whether a piece is on the list for a reader: out on the table, offered to them by name, and, where
 * hidden from the inventory, listed only to a reader shown what is hidden. A piece put out of sight,
 * in the graveyard or in an inventory is not on the table; one the reader cannot see, or whose name
 * is kept from them, is not offered by name.
 */
export function isOnRoster(standing: RosterStanding, reader: RosterReader): boolean {
  return standing.onTable && standing.nameable && (!standing.hiddenFromInventory || reader.seesHidden);
}

/**
 * The characters on the table a reader is shown, gathered by the side of the fight each stands on as
 * the list of targets gathers them (see `sectionsBySide`), each side in the order the cards were given,
 * which is the order the pieces stand in the room.
 */
export function buildCharacterRoster<C extends { readonly standing: RosterStanding }>(
  cards: readonly C[],
  reader: RosterReader
): SideSection<C>[] {
  return sectionsBySide(
    cards.filter((card) => isOnRoster(card.standing, reader)),
    (card) => card.standing.side
  );
}

/**
 * Whether two readings of one piece's card draw the same, so that a change to the piece that leaves
 * its card as it was, as moving it does, leaves the list as it was.
 */
export function sameRosterCard<P>(a: RosterCard<P>, b: RosterCard<P>): boolean {
  return (
    a.piece === b.piece &&
    a.name === b.name &&
    a.image === b.image &&
    a.standing.onTable === b.standing.onTable &&
    a.standing.nameable === b.standing.nameable &&
    a.standing.hiddenFromInventory === b.standing.hiddenFromInventory &&
    a.standing.side === b.standing.side &&
    sameList(a.gauges, b.gauges, sameGauge)
  );
}

function sameGauge(a: RosterGauge, b: RosterGauge): boolean {
  return (
    a.numbers === b.numbers &&
    a.kept === b.kept &&
    a.gauge.identifier === b.gauge.identifier &&
    a.gauge.name === b.gauge.name &&
    a.gauge.ratio === b.gauge.ratio &&
    a.gauge.color === b.gauge.color
  );
}

import { roundNext, type TurnSnapshot, type TurnTable } from '@axe/domain/tabletop/turn-machine';

/** A turn the round comes to, and the round it comes in. */
export interface QueuedTurn {
  readonly identifier: string;
  readonly round: number;
}

/**
 * The turns from the one being taken on, until everybody the round goes round has come up once: those
 * still to move in this round, and after them in the next whoever has had their turn. Nothing before the
 * first round.
 *
 * It is worked out by pressing the round on rather than by reading its order, so that whoever waits to step
 * in, was stepped in front of or stands on a side whose phase comes later is where the round will have them.
 * Where a side moves freely through its phase, its pieces come in the order a press would take them.
 */
export function comingTurns(state: TurnSnapshot, table: TurnTable): QueuedTurn[] {
  if (state.phase === 'idle') return [];
  const turns = new Map<string, QueuedTurn>();
  const waited = new Set(table.order);
  const most = 2 * (table.order.length + table.sides.length) + 4;
  let at = state;
  for (let press = 0; ; press++) {
    const { phase, currentIdentifier: identifier, round } = at;
    if (phase === 'acting' && identifier !== '' && !turns.has(identifier)) turns.set(identifier, { identifier, round });
    waited.delete(identifier);
    if (waited.size < 1 || press >= most) return [...turns.values()];
    at = roundNext(at, table).state;
  }
}

/** Whoever comes up in a line of turns, and how it stands for the reader. */
export interface TurnInLine {
  readonly kind: 'turn';
  readonly identifier: string;
  readonly round: number;
  readonly isNow: boolean;
  readonly isNext: boolean;
  /** Whether it is the one being taken, by somebody the reader cannot see, of whom nothing else is told. */
  readonly isUnseen: boolean;
}

/** What parts a line of turns: the round, or the side, of those after it. */
export type LineDivider =
  { readonly kind: 'round'; readonly round: number } | { readonly kind: 'side'; readonly side: string };

/** One thing of a line of turns, from the turn being taken on. */
export type TurnLineEntry = TurnInLine | LineDivider;

/** What a reader is shown of the turns to come. */
export interface LineReader {
  /** Whose turn it is, empty for nobody's. */
  readonly current: string;
  /** The round the line begins in, which is told once at its head. */
  readonly round: number;
  /** Whether the reader may be told of a piece. */
  readonly isListed: (identifier: string) => boolean;
  /** The side a piece stands on, where the round goes side by side; left out where it does not. */
  readonly sideOf?: (identifier: string) => string | null;
}

/**
 * The turns to come as one reader is shown them: parted where the next round begins and, where the round
 * goes side by side, at each side. Whoever the reader cannot see is left out, but for the turn being taken,
 * which is told as somebody's unseen. Nothing is told to come next where that is somebody unseen.
 */
export function turnLineOf(coming: readonly QueuedTurn[], reader: LineReader): TurnLineEntry[] {
  const { current, isListed, sideOf } = reader;
  const next = coming[coming[0]?.identifier === current ? 1 : 0]?.identifier;
  const line: TurnLineEntry[] = [];
  let round = reader.round;
  let side: string | null = null;
  for (const turn of coming) {
    const { identifier } = turn;
    const isNow = identifier === current;
    const isUnseen = !isListed(identifier);
    if (isUnseen && !isNow) continue;
    if (turn.round !== round) {
      round = turn.round;
      side = null;
      line.push({ kind: 'round', round });
    }
    const on: string | null = isUnseen ? null : (sideOf?.(identifier) ?? null);
    if (on !== null && on !== side) line.push({ kind: 'side', side: on });
    side = on;
    line.push({ kind: 'turn', identifier, round, isNow, isNext: identifier === next, isUnseen });
  }
  return line;
}

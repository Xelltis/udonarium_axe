import type { ReplayVoiceSpan } from '@axe/domain/voice/replay-voice-plan';

/** When a piece of voice was heard, as `ReplayVoiceSpan` says. */
type HeardSpan = Pick<ReplayVoiceSpan, 'startedAt' | 'endedAt'>;

/** A row of a recording as it stood before it was edited: its sequence number and when it happened. */
export interface ReplayVoiceRow {
  readonly seq: number;
  readonly at: number;
}

/**
 * The pieces of voice a recording saved from edits keeps, of those of the recording it was edited from.
 *
 * Each row of the recording as it stood holds the voices heard from when it happened up to when the
 * next row did, as the board plays them back step by step; the first row holds those heard before it
 * too, and the last those after it. A piece goes along unless more than half of its sound was heard
 * under rows taken out, those whose sequence numbers `kept` leaves out. A row moved keeps its voices
 * where they were heard, as a piece is never moved. Pieces come back in the order given.
 */
export function replayVoicesKept<P extends HeardSpan>(
  pieces: readonly P[],
  rows: readonly ReplayVoiceRow[],
  kept: ReadonlySet<number>
): P[] {
  if (rows.length < 1) return [];
  const ordered = [...rows].sort((a, b) => a.at - b.at);
  return pieces.filter((piece) => keptShareOf(piece, ordered, kept) * 2 >= 1);
}

/** How much of a piece's sound was heard under rows kept, from 0 to 1; a piece of no length goes by where it began. */
function keptShareOf(piece: HeardSpan, rows: readonly ReplayVoiceRow[], kept: ReadonlySet<number>): number {
  const first = Math.max(0, lastRowAtOrBefore(rows, piece.startedAt));
  const length = piece.endedAt - piece.startedAt;
  if (length <= 0) return kept.has(rows[first].seq) ? 1 : 0;
  let keptMs = 0;
  for (let index = first; index < rows.length && (index === first || rows[index].at < piece.endedAt); index++) {
    const from = index === first ? piece.startedAt : rows[index].at;
    const to = index + 1 < rows.length ? Math.min(rows[index + 1].at, piece.endedAt) : piece.endedAt;
    if (to > from && kept.has(rows[index].seq)) keptMs += to - from;
  }
  return keptMs / length;
}

/** Where the last row that happened at or before `at` stands among rows in time order, or -1 for none. */
function lastRowAtOrBefore(rows: readonly ReplayVoiceRow[], at: number): number {
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (rows[middle].at <= at) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

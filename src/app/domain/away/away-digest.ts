/** Where a table stood when the reader last looked at it. */
export interface AwayMark {
  /** When that was, in milliseconds since the epoch. */
  readonly at: number;
  readonly round: number;
  /** Whose turn it was, by name; empty for nobody's. */
  readonly turn: string;
}

/** A line said, as far as it is counted. */
export interface AwayLine {
  readonly identifier: string;
  readonly at: number;
  readonly isRoll: boolean;
  /** Whether it was said to the reader and not to the table. */
  readonly isToMe: boolean;
  readonly isMine: boolean;
}

/** What went on at a table while the reader was away. */
export interface AwayDigest {
  readonly since: number;
  readonly lines: number;
  readonly rolls: number;
  readonly whispers: number;
  /** The first line the reader has not seen; empty where nothing was said. */
  readonly firstLine: string;
  /** How the turn moved on, or null where it is as it was. */
  readonly turn: { readonly from: AwayMark; readonly to: Omit<AwayMark, 'at'> } | null;
}

/** How long somebody has to have been away for what went on meanwhile to be told of, in milliseconds. */
export const AWAY_MS = 30 * 60 * 1000;

/** What went on since the reader last looked, or null where they were not away for long, or nothing did. */
export function digestSince(
  mark: AwayMark | null,
  now: Omit<AwayMark, 'at'> & { readonly at: number },
  lines: readonly AwayLine[]
): AwayDigest | null {
  if (!mark || now.at - mark.at < AWAY_MS) return null;
  const unseen = lines.filter(({ at, isMine }) => at > mark.at && !isMine).sort((a, b) => a.at - b.at);
  const hasMoved = now.round !== mark.round || now.turn !== mark.turn;
  if (unseen.length < 1 && !hasMoved) return null;
  return {
    since: mark.at,
    lines: unseen.filter(({ isRoll }) => !isRoll).length,
    rolls: unseen.filter(({ isRoll }) => isRoll).length,
    whispers: unseen.filter(({ isToMe }) => isToMe).length,
    firstLine: unseen[0]?.identifier ?? '',
    turn: hasMoved ? { from: mark, to: { round: now.round, turn: now.turn } } : null,
  };
}

/** Reads where each table stood, by the room, leaving out what is none and what is long gone. */
export function readMarks(value: unknown, now: number, keptFor: number): Record<string, AwayMark> {
  if (typeof value !== 'object' || value === null) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, Partial<AwayMark> | null>).flatMap(([room, mark]) =>
      typeof mark?.at === 'number' && now - mark.at < keptFor
        ? [
            [
              room,
              {
                at: mark.at,
                round: typeof mark.round === 'number' ? mark.round : 0,
                turn: typeof mark.turn === 'string' ? mark.turn : '',
              },
            ],
          ]
        : []
    )
  );
}

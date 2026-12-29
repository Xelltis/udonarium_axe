import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  canViewReplayEvent,
  findTargetAt,
  type ReplayEvent,
  ReplayEventKind,
  type ReplayManifest,
  type ReplayViewer,
} from '@axe/domain/replay/replay-event';
import { isSystemReplayChat, REPLAY_CAUGHT_UP_FLAG } from '@axe/domain/replay/replay-event-category';

export interface RecapLine {
  readonly name: string;
  readonly text: string;
}

/** A stretch of the evening: what it was called, and the first thing said in it. */
export interface RecapPart {
  readonly heading: string;
  readonly opening: RecapLine | null;
}

/** What a recording says of an evening, for its recap to be written from. */
export interface RecapDraft {
  readonly elapsedMs: number;
  readonly parts: readonly RecapPart[];
  /** The rounds fought; 0 where nothing was. */
  readonly rounds: number;
  /** The last thing said, or null where it is told already. */
  readonly last: RecapLine | null;
}

export interface RecapWords {
  readonly elapsed: (ms: number) => string;
  readonly fought: (rounds: number) => string;
  readonly opened: string;
  readonly closed: string;
  readonly line: (line: RecapLine) => string;
}

/** As many letters as are kept of a line said. */
const LINE_LENGTH = 90;
/** The most stretches told, the first ones before the last. */
const MOST_PARTS = 20;

/** Somebody who plays and is nobody in particular, so that nothing kept to one seat or to the game master is told. */
const ANY_PLAYER: ReplayViewer = { userId: '', role: PeerRole.Player };

/**
 * Tells an evening by the marks put in its recording, or by the tables it moved between where it has none, each with
 * the first thing said there. Only what every player saw is told, as a recap is to be handed round.
 */
export function draftRecap(
  events: readonly ReplayEvent[],
  manifest: Pick<ReplayManifest, 'startedAt' | 'endedAt' | 'targets'>
): RecapDraft {
  const seen = events.filter(
    (event) => canViewReplayEvent(event, ANY_PLAYER) && event.detail[REPLAY_CAUGHT_UP_FLAG] !== true
  );
  const headed = seen.some(({ kind }) => kind === ReplayEventKind.Marker)
    ? ReplayEventKind.Marker
    : ReplayEventKind.TableChange;
  const parts: { heading: string; opening: RecapLine | null }[] = [{ heading: '', opening: null }];
  let rounds = 0;
  let last: RecapLine | null = null;
  for (const event of seen) {
    if (event.kind === headed) {
      const heading = headingOf(event, manifest);
      if (heading && heading !== parts.at(-1)!.heading) parts.push({ heading, opening: null });
    } else if (event.kind === ReplayEventKind.TurnChange) {
      rounds = Math.max(rounds, Number(event.detail['round']) || 0);
    } else {
      const line = lineOf(event);
      if (!line) continue;
      parts.at(-1)!.opening ??= line;
      last = line;
    }
  }
  const told = parts.filter(({ heading, opening }) => heading || opening);
  return {
    elapsedMs: Math.max(0, (manifest.endedAt ?? 0) - manifest.startedAt, seen.at(-1)?.t ?? 0),
    parts: told.slice(0, MOST_PARTS),
    rounds,
    last: told.some(({ opening }) => opening === last) ? null : last,
  };
}

/** A recap written out of what a recording says, in the words given, for whoever keeps the book to go on from. */
export function writeRecap(draft: RecapDraft, words: RecapWords): string {
  const parts = draft.parts.map(({ heading, opening }) =>
    [heading ? `■ ${heading}` : words.opened, ...(opening ? [words.line(opening)] : [])].join('\n')
  );
  return [
    words.elapsed(draft.elapsedMs),
    ...parts,
    ...(draft.rounds > 0 ? [words.fought(draft.rounds)] : []),
    ...(draft.last ? [`${words.closed}\n${words.line(draft.last)}`] : []),
  ].join('\n\n');
}

function headingOf(event: ReplayEvent, manifest: Pick<ReplayManifest, 'targets'>): string {
  if (event.kind === ReplayEventKind.Marker) return `${event.detail['label'] ?? ''}`.trim();
  const to = `${event.detail['to'] ?? ''}`;
  return to ? (findTargetAt(manifest, to, event.seq)?.name ?? '').trim() : '';
}

/** What somebody said aloud, on one line and no longer than is worth telling; null for a roll and for what the tool said. */
function lineOf(event: ReplayEvent): RecapLine | null {
  if (event.kind !== ReplayEventKind.ChatMessage || isSystemReplayChat(event)) return null;
  const text = `${event.detail['text'] ?? ''}`.replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const letters = [...text];
  return {
    name: `${event.detail['name'] ?? ''}`.trim(),
    text: letters.length > LINE_LENGTH ? `${letters.slice(0, LINE_LENGTH).join('')}…` : text,
  };
}

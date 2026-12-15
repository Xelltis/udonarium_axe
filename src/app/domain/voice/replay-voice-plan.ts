import type { ReplayVoiceCue } from '@axe/domain/replay/replay-soundtrack';
import type { ReplayHeardSpan } from '@axe/domain/replay/video/replay-video-timeline';

/** What the plan of a recording's voices reads of each piece of them. */
export interface ReplayVoiceSpan {
  readonly id: number;
  readonly userId: string;
  /**
   * When its sound began and ended, in milliseconds on the clock the recording's events are stamped
   * `at` with, never the `t` counted from the recording's start.
   */
  readonly startedAt: number;
  readonly endedAt: number;
  /** The space the room's call rang in as it was taken down, empty for none. */
  readonly space: string;
}

/** A stretch of one piece, placed to play. */
export interface ReplayVoicePart {
  readonly pieceId: number;
  readonly userId: string;
  readonly space: string;
  /** When it plays, in milliseconds from the start of the plan. */
  readonly atMs: number;
  /** How far into the piece it starts, in milliseconds. */
  readonly offsetMs: number;
  readonly durationMs: number;
}

/** The voices heard between two moments of a recording, laid out to play one after another. */
export interface ReplayVoicePlan {
  /** How long it plays, from its start to the end of the last voice; 0 when no voice was heard. */
  readonly lengthMs: number;
  readonly parts: readonly ReplayVoicePart[];
}

/** A plan with nothing in it. */
export const EMPTY_REPLAY_VOICE_PLAN: ReplayVoicePlan = { lengthMs: 0, parts: [] };

/**
 * Lays out the voices heard from one moment of a recording up to the next, as they fell, each piece
 * cut to the moments given, which are on the clock its events are stamped `at` with, with every pause in which no one speaks held to `pauseMs` at most, the
 * one before the first voice too. Voices heard together play together. The plan ends with the last
 * voice, so a quiet stretch after it adds nothing; one with no voice in it is empty.
 */
export function planReplayVoices(
  spans: readonly ReplayVoiceSpan[],
  from: number,
  to: number,
  pauseMs: number
): ReplayVoicePlan {
  if (!(to > from)) return EMPTY_REPLAY_VOICE_PLAN;
  const cut = spans
    .map((span) => ({ span, start: Math.max(span.startedAt, from), end: Math.min(span.endedAt, to) }))
    .filter((piece) => piece.end > piece.start)
    .sort((a, b) => a.start - b.start || a.span.id - b.span.id);
  if (cut.length < 1) return EMPTY_REPLAY_VOICE_PLAN;

  const busy: { start: number; end: number; atMs: number }[] = [];
  let heardUntil = from;
  let lengthMs = 0;
  for (const piece of cut) {
    const last = busy[busy.length - 1];
    if (last && piece.start <= last.end) {
      if (piece.end > last.end) {
        lengthMs += piece.end - last.end;
        last.end = piece.end;
        heardUntil = piece.end;
      }
      continue;
    }
    lengthMs += Math.min(piece.start - heardUntil, Math.max(0, pauseMs));
    busy.push({ start: piece.start, end: piece.end, atMs: lengthMs });
    lengthMs += piece.end - piece.start;
    heardUntil = piece.end;
  }

  const placeOf = (start: number): number => {
    let stretch = busy[0];
    for (const candidate of busy) if (candidate.start <= start) stretch = candidate;
    return stretch.atMs + (start - stretch.start);
  };
  const parts = cut.map(({ span, start, end }) => ({
    pieceId: span.id,
    userId: span.userId,
    space: span.space,
    atMs: placeOf(start),
    offsetMs: start - span.startedAt,
    durationMs: end - start,
  }));
  return { lengthMs, parts };
}

/**
 * The voices of a video placed on its clock: in each stretch of it, those heard between the moments
 * of the day it carries, found by `piecesOf` and laid out as `planReplayVoices` lays them, from where
 * the stretch starts.
 */
export function replayVoiceCuesOf(
  spans: readonly ReplayHeardSpan[],
  piecesOf: (fromAt: number, toAt: number) => readonly ReplayVoiceSpan[],
  pauseMs: number,
  gain: number
): ReplayVoiceCue[] {
  return spans.flatMap((span) =>
    planReplayVoices(piecesOf(span.fromAt, span.toAt), span.fromAt, span.toAt, pauseMs).parts.map((part) => ({
      pieceId: part.pieceId,
      startMs: span.startMs + part.atMs,
      offsetMs: part.offsetMs,
      durationMs: part.durationMs,
      gain,
      space: part.space,
    }))
  );
}

/** What the list of people a recording's voices hold reads of each piece. */
export interface ReplayVoiceSpeakerSource extends ReplayVoiceSpan {
  readonly name: string;
}

/** One person whose voice a recording holds. */
export interface ReplayVoiceSpeaker {
  readonly userId: string;
  /** The name they went by in their last piece. */
  readonly name: string;
  /** How long their voice was heard in all, in milliseconds. */
  readonly heardMs: number;
}

/** The people whose voices a recording holds, in the order they were first heard. */
export function replayVoiceSpeakers(pieces: readonly ReplayVoiceSpeakerSource[]): ReplayVoiceSpeaker[] {
  const speakers = new Map<string, { name: string; heardMs: number; lastAt: number }>();
  for (const piece of [...pieces].sort((a, b) => a.startedAt - b.startedAt || a.id - b.id)) {
    const heardMs = Math.max(0, piece.endedAt - piece.startedAt);
    const known = speakers.get(piece.userId);
    if (!known) {
      speakers.set(piece.userId, { name: piece.name, heardMs, lastAt: piece.startedAt });
      continue;
    }
    known.heardMs += heardMs;
    if (piece.startedAt >= known.lastAt) {
      known.name = piece.name || known.name;
      known.lastAt = piece.startedAt;
    }
  }
  return [...speakers].map(([userId, { name, heardMs }]) => ({ userId, name, heardMs }));
}

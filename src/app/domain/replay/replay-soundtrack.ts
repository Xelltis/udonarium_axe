import { backgroundSoundLevel } from '@axe/domain/media/background-sound-level';
import { type ReplayEvent, ReplayEventKind } from '@axe/domain/replay/replay-event';
import type { ReplayStoryboard } from '@axe/domain/replay/replay-storyboard';

export const REPLAY_SE_GAIN = 0.9;
export const REPLAY_BGM_GAIN = 0.45;
export const REPLAY_BGM_FADE_MS = 600;
export const REPLAY_BGS_GAIN = 0.45;
export const REPLAY_BGS_FADE_MS = 1500;
/** How long a jingle takes to come in and to be cut, short enough to keep its first beat. */
export const REPLAY_JINGLE_FADE_MS = 60;

export interface ReplaySoundCue {
  audioIdentifier: string;
  startMs: number;
  offsetMs: number;
  gain: number;
}

export interface ReplayBgmCue extends ReplaySoundCue {
  endMs: number;
  fadeMs: number;
  /** Whether the piece plays once through and falls silent, as a jingle does, rather than going round. */
  once?: boolean;
}

/**
 * A stretch of a voice of the recording's call, placed in the video: a piece of it, read by its id,
 * from `offsetMs` into it for `durationMs`, rung in the space its call rang in (empty for none).
 */
export interface ReplayVoiceCue {
  pieceId: number;
  startMs: number;
  offsetMs: number;
  durationMs: number;
  gain: number;
  space: string;
}

export interface ReplaySoundtrack {
  effects: readonly ReplaySoundCue[];
  music: readonly ReplayBgmCue[];
  /** The voices of the call that go in, none when absent. */
  voices?: readonly ReplayVoiceCue[];
  totalMs: number;
}

export const EMPTY_REPLAY_SOUNDTRACK: ReplaySoundtrack = { effects: [], music: [], totalMs: 0 };

export interface ReplaySoundChoice {
  withEffects: boolean;
  withMusic: boolean;
}

export const DEFAULT_REPLAY_SOUND_CHOICE: ReplaySoundChoice = { withEffects: true, withMusic: true };

/**
 * The sound effects and music of a replay video, timed on the clock of its timeline (anything that
 * tells the time of a sequence number and the length of the whole).
 *
 * Events the clock does not reach are passed over. Each change of music ends the track
 * before it, and a track still playing runs to the end. A jingle is music that plays once through
 * from its start and falls silent, cutting the track before it as a change does and cut in turn by
 * the next, which brings the track back from where it was held. Background sounds go with the music
 * but overlap it and one another, each running from its start to its stop at the room volume it was
 * started at. Empty when the clock has no length or both kinds of sound are left out.
 */
export function buildReplaySoundtrack(
  events: readonly ReplayEvent[],
  storyboard: Pick<ReplayStoryboard, 'timeOfSeq' | 'totalMs'>,
  choice: ReplaySoundChoice = DEFAULT_REPLAY_SOUND_CHOICE
): ReplaySoundtrack {
  if (storyboard.totalMs < 1) return EMPTY_REPLAY_SOUNDTRACK;
  if (!choice.withEffects && !choice.withMusic) return EMPTY_REPLAY_SOUNDTRACK;

  const effects: ReplaySoundCue[] = [];
  const music: ReplayBgmCue[] = [];
  let playing: ReplayBgmCue | null = null;
  const backgrounds = new Map<string, ReplayBgmCue>();

  for (const event of events) {
    const startMs = storyboard.timeOfSeq.get(event.seq);
    if (startMs === undefined || startMs >= storyboard.totalMs) continue;

    if (event.kind === ReplayEventKind.MediaSoundEffect) {
      if (!choice.withEffects) continue;
      const audioIdentifier = String(event.detail['identifier'] ?? '').trim();
      if (audioIdentifier.length > 0) {
        effects.push({ audioIdentifier, startMs, offsetMs: 0, gain: REPLAY_SE_GAIN });
      }
      continue;
    }

    if (event.kind === ReplayEventKind.MediaBackgroundSound) {
      if (!choice.withMusic) continue;
      const audioIdentifier = (event.targetId ?? '').trim();
      if (audioIdentifier.length < 1) continue;
      const running = backgrounds.get(audioIdentifier);
      if (running) {
        running.endMs = startMs;
        if (running.endMs > running.startMs) music.push(running);
        backgrounds.delete(audioIdentifier);
      }
      if (event.detail['isPlaying'] !== true) continue;
      backgrounds.set(audioIdentifier, {
        audioIdentifier,
        startMs,
        offsetMs: 0,
        gain: REPLAY_BGS_GAIN * backgroundSoundLevel(event.detail['volume']),
        endMs: storyboard.totalMs,
        fadeMs: REPLAY_BGS_FADE_MS,
      });
      continue;
    }

    if (event.kind !== ReplayEventKind.MediaBgm || !choice.withMusic) continue;

    if (playing) {
      playing.endMs = startMs;
      if (playing.endMs > playing.startMs) music.push(playing);
      playing = null;
    }

    const audioIdentifier = (event.targetId ?? '').trim();
    if (audioIdentifier.length < 1 || event.detail['isPlaying'] !== true) continue;

    const once = event.detail['once'] === true;
    playing = {
      audioIdentifier,
      startMs,
      offsetMs: Math.max(0, Math.round(Number(event.detail['startTime'] ?? 0) * 1000)),
      gain: REPLAY_BGM_GAIN,
      endMs: storyboard.totalMs,
      fadeMs: once ? REPLAY_JINGLE_FADE_MS : REPLAY_BGM_FADE_MS,
      ...(once ? { once } : {}),
    };
  }

  if (playing && playing.endMs > playing.startMs) music.push(playing);
  for (const running of backgrounds.values()) if (running.endMs > running.startMs) music.push(running);

  return { effects, music, totalMs: storyboard.totalMs };
}

/** The sounds a soundtrack plays, effects first, one entry per cue and so with repeats. */
export function collectSoundtrackAssetIds(soundtrack: ReplaySoundtrack): string[] {
  return [...soundtrack.effects, ...soundtrack.music].map((cue) => cue.audioIdentifier);
}

/** Whether a soundtrack has any sound at all. */
export function hasReplaySound(soundtrack: ReplaySoundtrack): boolean {
  return soundtrack.effects.length > 0 || soundtrack.music.length > 0 || (soundtrack.voices?.length ?? 0) > 0;
}

/**
 * A soundtrack cut down to a shorter length, dropping cues that start after it and ending music and
 * voices at it.
 *
 * One that is already no longer comes back as it is; a length under a millisecond gives an empty one.
 */
export function clipReplaySoundtrack(soundtrack: ReplaySoundtrack, totalMs: number): ReplaySoundtrack {
  if (totalMs >= soundtrack.totalMs) return soundtrack;
  if (totalMs < 1) return EMPTY_REPLAY_SOUNDTRACK;

  const voices = soundtrack.voices
    ?.filter((cue) => cue.startMs < totalMs)
    .map((cue) => ({ ...cue, durationMs: Math.min(cue.durationMs, totalMs - cue.startMs) }));
  return {
    totalMs,
    effects: soundtrack.effects.filter((cue) => cue.startMs < totalMs),
    music: soundtrack.music
      .filter((cue) => cue.startMs < totalMs)
      .map((cue) => ({ ...cue, endMs: Math.min(cue.endMs, totalMs) }))
      .filter((cue) => cue.endMs > cue.startMs),
    ...(voices ? { voices } : {}),
  };
}

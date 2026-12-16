import {
  readVoicePeople,
  voiceGainOf,
  voicePersonOf,
  type VoicePersonSetting,
  writtenVoicePeople,
} from '@axe/domain/voice/voice-settings';

/** How the voices of a recording's call sound as it is played back, kept in this browser across recordings. */
export interface ReplayVoiceMix {
  /** How loud the voices are against the rest of the sound, in percent from 0 to 100. */
  readonly level: number;
  /** How each person sounds, by user id; a person not listed sounds as everyone does at first. */
  readonly people: Readonly<Record<string, VoicePersonSetting>>;
}

export const DEFAULT_REPLAY_VOICE_MIX: ReplayVoiceMix = { level: 100, people: {} };

/**
 * The mix as written down: a level missing or out of range falls back to the default, a person
 * written wrongly sounds as everyone does at first, and text that does not parse gives the default.
 */
export function readReplayVoiceMix(text: string | null): ReplayVoiceMix {
  if (!text) return DEFAULT_REPLAY_VOICE_MIX;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return DEFAULT_REPLAY_VOICE_MIX;
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return DEFAULT_REPLAY_VOICE_MIX;
  const level = (raw as Record<string, unknown>)['level'];
  return {
    level: typeof level === 'number' && Number.isFinite(level) ? Math.min(100, Math.max(0, level)) : 100,
    people: readVoicePeople((raw as Record<string, unknown>)['people']),
  };
}

/** The mix as written down, leaving out each person who sounds as everyone does at first. */
export function writeReplayVoiceMix(mix: ReplayVoiceMix): string {
  return JSON.stringify({ level: mix.level, people: writtenVoicePeople(mix.people) });
}

/** The gain a person's voice plays at, the level of all the voices taken in. */
export function replayVoiceGainOf(mix: ReplayVoiceMix, userId: string): number {
  return (mix.level / 100) * voiceGainOf(voicePersonOf(mix, userId));
}

/** Whether a person's voice is heard at all as the recording plays. */
export function isReplayVoiceHeard(mix: ReplayVoiceMix, userId: string): boolean {
  return replayVoiceGainOf(mix, userId) > 0;
}

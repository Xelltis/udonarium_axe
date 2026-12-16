import { PLAIN_VOICE, readVoiceEffect, type VoiceEffect, writeVoiceEffect } from '@axe/domain/voice/voice-effect';
import { VoiceSpeakAs, voiceSpeakAsOf } from '@axe/domain/voice/voice-seat';

/** How the voice goes out: whenever the microphone hears it, or only while a key or button is held. */
export type VoiceTalkMode = 'detect' | 'push';

/** How one person sounds to this reader, by their user id: louder or softer, or not at all. */
export interface VoicePersonSetting {
  /** In percent, from 0 to 200. */
  readonly volume: number;
  readonly muted: boolean;
}

/** How this reader takes part in voice calls, kept in this browser across rooms. */
export interface VoiceSettings {
  readonly talkMode: VoiceTalkMode;
  /** The line on the level meter, from 0 to 100, that a voice has to rise above to go out while it is detected. */
  readonly threshold: number;
  /** The key held to talk, as a `KeyboardEvent.code`. */
  readonly pushKey: string;
  /** The device id of the microphone chosen, or empty for the one the browser picks. */
  readonly microphone: string;
  readonly echoCancellation: boolean;
  readonly noiseSuppression: boolean;
  readonly autoGainControl: boolean;
  readonly speakAs: VoiceSpeakAs;
  /** What is done to this reader's voice where it speaks as no character with a voice of its own. */
  readonly voice: VoiceEffect;
  /** How each person sounds, by user id; a person not listed sounds as everyone does at first. */
  readonly people: Readonly<Record<string, VoicePersonSetting>>;
}

export const DEFAULT_VOICE_PERSON: VoicePersonSetting = { volume: 100, muted: false };

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  talkMode: 'detect',
  threshold: 35,
  pushKey: 'KeyV',
  microphone: '',
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  speakAs: 'name',
  voice: PLAIN_VOICE,
  people: {},
};

const MAX_PERSON_VOLUME = 200;
const KEY_CODE = /^[A-Za-z0-9]{1,24}$/;
const MAX_DEVICE_ID_LENGTH = 512;

/**
 * The settings as written down, field by field: a field missing, of the wrong kind or out of range
 * falls back to its default and leaves the others as written; text that does not parse gives the
 * defaults whole.
 */
export function readVoiceSettings(text: string | null): VoiceSettings {
  const raw = parsedObject(text);
  if (!raw) return DEFAULT_VOICE_SETTINGS;
  const d = DEFAULT_VOICE_SETTINGS;
  return {
    talkMode: raw['talkMode'] === 'push' ? 'push' : 'detect',
    threshold: numberIn(raw['threshold'], 0, 100, d.threshold),
    pushKey: typeof raw['pushKey'] === 'string' && KEY_CODE.test(raw['pushKey']) ? raw['pushKey'] : d.pushKey,
    microphone:
      typeof raw['microphone'] === 'string' && raw['microphone'].length <= MAX_DEVICE_ID_LENGTH
        ? raw['microphone']
        : d.microphone,
    echoCancellation: booleanOr(raw['echoCancellation'], d.echoCancellation),
    noiseSuppression: booleanOr(raw['noiseSuppression'], d.noiseSuppression),
    autoGainControl: booleanOr(raw['autoGainControl'], d.autoGainControl),
    speakAs: voiceSpeakAsOf(raw['speakAs']),
    voice: readVoiceEffect(raw['voice']),
    people: readVoicePeople(raw['people']),
  };
}

/**
 * The settings as written down, the voice as its short text, leaving out each person who sounds as
 * everyone does at first.
 */
export function writeVoiceSettings(settings: VoiceSettings): string {
  return JSON.stringify({
    ...settings,
    voice: writeVoiceEffect(settings.voice),
    people: writtenVoicePeople(settings.people),
  });
}

/** Anything that says how each person sounds, by user id, as the call's settings and the replay's mix do. */
export interface VoicePeopleHolder {
  readonly people: Readonly<Record<string, VoicePersonSetting>>;
}

/** How a person sounds to this reader. */
export function voicePersonOf(settings: VoicePeopleHolder, userId: string): VoicePersonSetting {
  return Object.hasOwn(settings.people, userId) ? settings.people[userId] : DEFAULT_VOICE_PERSON;
}

/** The settings with one person made to sound another way, the volume kept within its range. */
export function withVoicePerson<T extends VoicePeopleHolder>(
  settings: T,
  userId: string,
  change: Partial<VoicePersonSetting>
): T {
  const before = voicePersonOf(settings, userId);
  const person: VoicePersonSetting = {
    volume: numberIn(change.volume ?? before.volume, 0, MAX_PERSON_VOLUME, before.volume),
    muted: change.muted ?? before.muted,
  };
  return { ...settings, people: { ...settings.people, [userId]: person } };
}

/** The gain a person's voice is played at: nothing while muted, else the volume as a fraction. */
export function voiceGainOf(person: VoicePersonSetting): number {
  return person.muted ? 0 : person.volume / 100;
}

function isDefaultPerson(person: VoicePersonSetting): boolean {
  return person.volume === DEFAULT_VOICE_PERSON.volume && person.muted === DEFAULT_VOICE_PERSON.muted;
}

/** How each person sounds as written down, leaving out each who sounds as everyone does at first. */
export function writtenVoicePeople(
  people: Readonly<Record<string, VoicePersonSetting>>
): Record<string, VoicePersonSetting> {
  const written: Record<string, VoicePersonSetting> = {};
  for (const [userId, person] of Object.entries(people)) {
    if (!isDefaultPerson(person)) written[userId] = person;
  }
  return written;
}

/** How each person sounds as read back: a person written wrongly sounds as everyone does at first. */
export function readVoicePeople(value: unknown): Record<string, VoicePersonSetting> {
  if (!isPlainObject(value)) return {};
  const people: Record<string, VoicePersonSetting> = {};
  for (const [userId, raw] of Object.entries(value)) {
    if (!userId || userId === '__proto__' || !isPlainObject(raw)) continue;
    people[userId] = {
      volume: numberIn(raw['volume'], 0, MAX_PERSON_VOLUME, DEFAULT_VOICE_PERSON.volume),
      muted: booleanOr(raw['muted'], DEFAULT_VOICE_PERSON.muted),
    };
  }
  return people;
}

function parsedObject(text: string | null): Record<string, unknown> | null {
  if (!text) return null;
  try {
    const value: unknown = JSON.parse(text);
    return isPlainObject(value) ? value : null;
  } catch {
    return null;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function numberIn(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function booleanOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

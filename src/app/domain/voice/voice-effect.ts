import type { VoiceChainPlan, VoiceChainReverb } from '@axe/core/voice/voice-chain-plan';

/** A band the voice is narrowed to, as a telephone or a radio passes it. */
export type VoiceBand = 'none' | 'phone' | 'radio';

/** A space the voice rings in, on its way out. */
export type VoiceSpace = 'none' | 'room' | 'hall' | 'cave';

/**
 * What is done to a voice before it goes out: how high it is and how thick, how much of a machine it
 * sounds, the band it is narrowed to, the space it rings in and how it comes back as an echo.
 */
export interface VoiceEffect {
  /** In semitones, from -12 to 12. */
  readonly pitch: number;
  /** How thick the voice sounds apart from its pitch, from -6 to 6: above 0 its formants go down. */
  readonly body: number;
  /** How much of a machine it sounds, from 0 to 100. */
  readonly robot: number;
  readonly band: VoiceBand;
  readonly space: VoiceSpace;
  /** How strongly the echo comes back, from 0 (none) to 100. */
  readonly echo: number;
  /** How long the echo takes to come back, in milliseconds, from 100 to 800. */
  readonly echoDelay: number;
}

/** The voices offered ready made, in the order they are offered. */
export const VOICE_PRESETS = [
  'plain',
  'high',
  'low',
  'giant',
  'fairy',
  'robot',
  'radio',
  'phone',
  'cave',
  'echo',
] as const;

export type VoicePreset = (typeof VOICE_PRESETS)[number];

export const VOICE_PITCH_RANGE = 12;
export const VOICE_BODY_RANGE = 6;
export const VOICE_ECHO_DELAY_MIN = 100;
export const VOICE_ECHO_DELAY_MAX = 800;
export const VOICE_BANDS: readonly VoiceBand[] = ['none', 'phone', 'radio'];
export const VOICE_SPACES: readonly VoiceSpace[] = ['none', 'room', 'hall', 'cave'];

/** The voice as it is, which nothing is done to. */
export const PLAIN_VOICE: VoiceEffect = {
  pitch: 0,
  body: 0,
  robot: 0,
  band: 'none',
  space: 'none',
  echo: 0,
  echoDelay: 350,
};

const PRESET_EFFECTS: Readonly<Record<VoicePreset, VoiceEffect>> = {
  plain: PLAIN_VOICE,
  high: { ...PLAIN_VOICE, pitch: 5, body: -1 },
  low: { ...PLAIN_VOICE, pitch: -5, body: 1 },
  giant: { ...PLAIN_VOICE, pitch: -9, body: 3, space: 'hall' },
  fairy: { ...PLAIN_VOICE, pitch: 9, body: -3, space: 'room' },
  robot: { ...PLAIN_VOICE, robot: 100 },
  radio: { ...PLAIN_VOICE, band: 'radio' },
  phone: { ...PLAIN_VOICE, band: 'phone' },
  cave: { ...PLAIN_VOICE, space: 'cave' },
  echo: { ...PLAIN_VOICE, echo: 50 },
};

/** The effect a ready-made voice does. */
export function presetVoice(preset: VoicePreset): VoiceEffect {
  return PRESET_EFFECTS[preset];
}

/** The ready-made voice an effect is, or null for one adjusted by hand. */
export function presetOf(effect: VoiceEffect): VoicePreset | null {
  return VOICE_PRESETS.find((preset) => sameVoice(PRESET_EFFECTS[preset], effect)) ?? null;
}

/** Whether an effect does nothing to the voice, so the voice can go out as it is. */
export function isPlainVoice(effect: VoiceEffect): boolean {
  return (
    effect.pitch === 0 &&
    effect.body === 0 &&
    effect.robot === 0 &&
    effect.band === 'none' &&
    effect.space === 'none' &&
    effect.echo === 0
  );
}

/** Whether an effect changes how high or how thick the voice is, which takes the heaviest work. */
export function shiftsVoice(effect: VoiceEffect): boolean {
  return effect.pitch !== 0 || effect.body !== 0;
}

/** Whether two effects sound the same; the echo's delay counts only where there is an echo. */
export function sameVoice(a: VoiceEffect, b: VoiceEffect): boolean {
  return (
    a.pitch === b.pitch &&
    a.body === b.body &&
    a.robot === b.robot &&
    a.band === b.band &&
    a.space === b.space &&
    a.echo === b.echo &&
    (a.echo === 0 || a.echoDelay === b.echoDelay)
  );
}

/** How each space rings: how long it takes to die away and how much of it is heard. */
export const SPACE_REVERBS: Readonly<Record<Exclude<VoiceSpace, 'none'>, VoiceChainReverb>> = {
  room: { seconds: 0.6, wet: 0.22 },
  hall: { seconds: 1.8, wet: 0.3 },
  cave: { seconds: 3.2, wet: 0.42 },
};

/**
 * What the chain of effects does to the voice for an effect: the robot rung by its own share, a space
 * by how it rings, and an echo coming back as strongly again as it is loud, never building up.
 */
export function voiceChainOf(effect: VoiceEffect): VoiceChainPlan {
  const echo = effect.echo / 100;
  return {
    pitch: effect.pitch,
    body: effect.body,
    ring: effect.robot / 100,
    band: effect.band,
    reverb: effect.space === 'none' ? null : SPACE_REVERBS[effect.space],
    echo: echo > 0 ? { delay: effect.echoDelay / 1000, feedback: echo * 0.55, wet: echo * 0.6 } : null,
  };
}

/**
 * An effect written short, as a character keeps it in the room's save: the name of a ready-made
 * voice, or each part by a letter where it is adjusted by hand. The voice as it is writes nothing.
 */
export function writeVoiceEffect(effect: VoiceEffect): string {
  const preset = presetOf(effect);
  if (preset === 'plain') return '';
  if (preset) return preset;
  const parts = [`p${effect.pitch}`, `b${effect.body}`, `r${effect.robot}`, `n${effect.band}`, `s${effect.space}`];
  if (effect.echo > 0) parts.push(`e${effect.echo}`, `d${effect.echoDelay}`);
  return parts.join(' ');
}

/**
 * A voice bound to a character, as the character keeps it: the voice as it is by its name, so that
 * it is told apart from none being bound.
 */
export function writeBoundVoice(effect: VoiceEffect): string {
  return writeVoiceEffect(effect) || 'plain';
}

/** The voice bound to a character as it keeps it, or null where none is, as where nothing is written. */
export function readBoundVoice(text: unknown): VoiceEffect | null {
  return typeof text !== 'string' || text.trim() === '' ? null : readVoiceEffect(text);
}

/**
 * An effect as written short, part by part: a part missing, unknown or out of range is the voice's
 * own, so what a later version writes is read as far as this one knows it, and nothing written is
 * the voice as it is.
 */
export function readVoiceEffect(text: unknown): VoiceEffect {
  if (typeof text !== 'string') return PLAIN_VOICE;
  const written = text.trim();
  if ((VOICE_PRESETS as readonly string[]).includes(written)) return PRESET_EFFECTS[written as VoicePreset];
  const effect: { -readonly [K in keyof VoiceEffect]: VoiceEffect[K] } = { ...PLAIN_VOICE };
  for (const part of written.split(/\s+/)) {
    const value = part.slice(1);
    switch (part[0]) {
      case 'p':
        effect.pitch = whole(value, -VOICE_PITCH_RANGE, VOICE_PITCH_RANGE, 0);
        break;
      case 'b':
        effect.body = whole(value, -VOICE_BODY_RANGE, VOICE_BODY_RANGE, 0);
        break;
      case 'r':
        effect.robot = whole(value, 0, 100, 0);
        break;
      case 'n':
        effect.band = (VOICE_BANDS as readonly string[]).includes(value) ? (value as VoiceBand) : 'none';
        break;
      case 's':
        effect.space = (VOICE_SPACES as readonly string[]).includes(value) ? (value as VoiceSpace) : 'none';
        break;
      case 'e':
        effect.echo = whole(value, 0, 100, 0);
        break;
      case 'd':
        effect.echoDelay = whole(value, VOICE_ECHO_DELAY_MIN, VOICE_ECHO_DELAY_MAX, PLAIN_VOICE.echoDelay);
        break;
    }
  }
  return effect;
}

function whole(text: string, min: number, max: number, fallback: number): number {
  if (!/^-?\d+$/.test(text)) return fallback;
  const value = Number(text);
  return value >= min && value <= max ? value : fallback;
}

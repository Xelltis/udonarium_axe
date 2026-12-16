/** A narrowing of the voice's band, as a telephone or a radio passes it. */
export type VoiceChainBand = 'none' | 'phone' | 'radio';

/** A space the sound rings in: how long it takes to die away, and how much of it is heard. */
export interface VoiceChainReverb {
  /** In seconds, to 60 dB below. */
  readonly seconds: number;
  /** From 0 to 1, the sound as it came staying as loud. */
  readonly wet: number;
}

/** An echo: how late it comes back, how much of it comes back again, and how loud it is heard. */
export interface VoiceChainEcho {
  /** In seconds. */
  readonly delay: number;
  /** From 0 to less than 1. */
  readonly feedback: number;
  /** From 0 to 1. */
  readonly wet: number;
}

/** What a chain does to the sound passing through it, stage by stage, in Web Audio's own terms. */
export interface VoiceChainPlan {
  /** In semitones; moved only where this or `body` is not 0. */
  readonly pitch: number;
  /** In semitones the formants go down by. */
  readonly body: number;
  /** How much of the sound is rung at a low rate, as a robot sounds, from 0 to 1. */
  readonly ring: number;
  readonly band: VoiceChainBand;
  readonly reverb: VoiceChainReverb | null;
  readonly echo: VoiceChainEcho | null;
}

/** The plan that lets the sound through as it came. */
export const PLAIN_CHAIN: VoiceChainPlan = { pitch: 0, body: 0, ring: 0, band: 'none', reverb: null, echo: null };

/** Whether two plans do the same to a sound. */
export function sameChain(a: VoiceChainPlan, b: VoiceChainPlan): boolean {
  return (
    a.pitch === b.pitch &&
    a.body === b.body &&
    a.ring === b.ring &&
    a.band === b.band &&
    a.reverb?.seconds === b.reverb?.seconds &&
    a.reverb?.wet === b.reverb?.wet &&
    a.echo?.delay === b.echo?.delay &&
    a.echo?.feedback === b.echo?.feedback &&
    a.echo?.wet === b.echo?.wet
  );
}

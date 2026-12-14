/** The quietest level the meter shows, in dB below full scale; anything softer reads as 0. */
export const METER_FLOOR_DB = -70;
/** The loudest level the meter shows, in dB below full scale; anything louder reads as 100. */
export const METER_CEILING_DB = -10;

/** The root mean square of a stretch of samples, each between -1 and 1; 0 for none. */
export function rmsOf(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (const sample of samples) sum += sample * sample;
  return Math.sqrt(sum / samples.length);
}

/**
 * A level as the meter shows it, from 0 to 100: the decibels below full scale, spread evenly from
 * {@link METER_FLOOR_DB} to {@link METER_CEILING_DB}, so a voice and the noise of the room sit far
 * apart on it where a plain fraction would crowd both against 0.
 */
export function meterOf(rms: number): number {
  if (!(rms > 0)) return 0;
  const db = 20 * Math.log10(rms);
  const fraction = (db - METER_FLOOR_DB) / (METER_CEILING_DB - METER_FLOOR_DB);
  return Math.min(100, Math.max(0, fraction * 100));
}

/**
 * Whether a voice is heard, from its level read again and again: it opens as soon as the level
 * reaches the threshold, and closes only once the level has stayed below it for the hangover, so the
 * pauses between words do not cut a sentence into pieces.
 */
export class VoiceActivityGate {
  private openUntil = Number.NEGATIVE_INFINITY;
  private _open = false;

  /** @param hangoverMs How long the gate stays open once the level has fallen below the threshold. */
  constructor(private readonly hangoverMs = 400) {}

  /** Whether the gate is open after the last reading. */
  get open(): boolean {
    return this._open;
  }

  /** Takes one reading of the level against the threshold, both on the meter's 0 to 100, at a time in milliseconds. */
  update(meter: number, threshold: number, now: number): boolean {
    if (meter >= threshold && meter > 0) this.openUntil = now + this.hangoverMs;
    this._open = now < this.openUntil;
    return this._open;
  }

  /** Closes the gate at once, as when the microphone is turned off. */
  reset(): void {
    this.openUntil = Number.NEGATIVE_INFINITY;
    this._open = false;
  }
}

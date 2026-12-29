import type { ReplayBgmCue, ReplaySoundtrack } from '@axe/domain/replay/replay-soundtrack';

/** How far a piece of music may drift from where the replay is before it is set right, in seconds. */
const DRIFT_S = 0.7;
/** The longest step between two moments that still sounds what lies between them; a longer one is a jump. */
const STEP_MS = 2000;

/**
 * Sounds a replay as it is shown: the music of the moment, going round as it did, and each effect as its moment is
 * passed. Silent until it is turned on, as a page may not sound before its reader has touched it.
 */
export class WatchSound {
  private readonly playing = new Map<ReplayBgmCue, HTMLAudioElement>();
  private readonly urls = new Map<string, Promise<string | null>>();
  private last = 0;
  private isOn = false;
  private isGone = false;

  constructor(
    private track: ReplaySoundtrack,
    private readonly soundOf: (identifier: string) => Promise<Blob | null>
  ) {}

  /** Goes by the sounds of another way of showing the same replay. */
  follow(track: ReplaySoundtrack): void {
    this.hush();
    this.track = track;
  }

  turn(isOn: boolean): void {
    this.isOn = isOn;
    if (!isOn) this.hush();
  }

  /** Sounds the moment the replay is at, or falls silent while it stands still. */
  at(ms: number, isRunning: boolean): void {
    const from = this.last;
    this.last = ms;
    if (!this.isOn || !isRunning) {
      this.hush();
      return;
    }
    if (ms > from && ms - from < STEP_MS) {
      for (const { audioIdentifier, startMs, gain } of this.track.effects) {
        if (startMs > from && startMs <= ms) void this.sound(audioIdentifier, gain);
      }
    }
    for (const [cue, element] of this.playing) {
      if (ms >= cue.startMs && ms < cue.endMs) continue;
      element.pause();
      this.playing.delete(cue);
    }
    for (const cue of this.track.music) if (ms >= cue.startMs && ms < cue.endMs) this.keepUp(cue, ms);
  }

  dispose(): void {
    this.isGone = true;
    this.hush();
    for (const url of this.urls.values()) void url.then((made) => made && URL.revokeObjectURL(made));
    this.urls.clear();
  }

  private hush(): void {
    for (const element of this.playing.values()) element.pause();
    this.playing.clear();
  }

  private keepUp(cue: ReplayBgmCue, ms: number): void {
    const element = this.playing.get(cue);
    if (!element) {
      const made = new Audio();
      made.loop = cue.once !== true;
      this.playing.set(cue, made);
      void this.urlOf(cue.audioIdentifier).then((url) => {
        if (!url || this.playing.get(cue) !== made) return;
        made.src = url;
        void made.play().catch(() => undefined);
      });
      return;
    }
    const fade = cue.fadeMs > 0 ? Math.min(1, (ms - cue.startMs) / cue.fadeMs, (cue.endMs - ms) / cue.fadeMs) : 1;
    element.volume = Math.min(1, Math.max(0, cue.gain * fade));
    const { duration } = element;
    if (!Number.isFinite(duration) || duration <= 0) return;
    const wanted = (cue.offsetMs + ms - cue.startMs) / 1000;
    if (cue.once && wanted >= duration) return;
    const place = wanted % duration;
    if (Math.abs(element.currentTime - place) > DRIFT_S) element.currentTime = place;
  }

  private async sound(identifier: string, gain: number): Promise<void> {
    const url = await this.urlOf(identifier);
    if (!url || !this.isOn) return;
    const element = new Audio(url);
    element.volume = Math.min(1, Math.max(0, gain));
    await element.play().catch(() => undefined);
  }

  private urlOf(identifier: string): Promise<string | null> {
    const known = this.urls.get(identifier);
    if (known) return known;
    const made = this.soundOf(identifier).then((blob) => (blob && !this.isGone ? URL.createObjectURL(blob) : null));
    this.urls.set(identifier, made);
    return made;
  }
}

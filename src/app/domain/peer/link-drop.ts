/**
 * A drop of this seat's link to the room server that the link came back from: when the drop was
 * first known, by this device's clock, and how long the link stayed down.
 */
export interface LinkDrop {
  /** When the link was first known to be down, in milliseconds since the epoch by this device's clock. */
  readonly at: number;
  /** How long the link stayed down until it came back, in milliseconds. */
  readonly ms: number;
}

/** How many drops are kept, the newest first; any older one is let go. */
export const LINK_DROPS_KEPT = 10;

/** Words for a length of time, as the key they are translated by and the numbers that fill them in. */
export interface LengthWords {
  readonly key: string;
  readonly params: Readonly<Record<string, number>>;
}

/**
 * The words for how long a link stayed down, counted in whole units cut down rather than rounded:
 * seconds under a minute, minutes and seconds under an hour, and hours and minutes from an hour on.
 */
export function linkDropLengthWords(ms: number): LengthWords {
  const seconds = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
  if (seconds < 60) return { key: 'feature.lobby.linkQuality.drops.seconds', params: { s: seconds } };
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return { key: 'feature.lobby.linkQuality.drops.minutes', params: { m: minutes, s: seconds % 60 } };
  }
  return { key: 'feature.lobby.linkQuality.drops.hours', params: { h: Math.floor(minutes / 60), m: minutes % 60 } };
}

const HASH = '#'.charCodeAt(0);

/**
 * The red, green and blue of a hex colour, each from 0 to 255: three, six or eight digits, with or
 * without the `#`, where the last two of eight are its opacity and are left out. Null where the
 * colour is not written in hex.
 */
export function hexChannels(color: string): [number, number, number] | null {
  const written = color.trim();
  const from = written.charCodeAt(0) === HASH ? 1 : 0;
  const digits = written.length - from;
  const each = digits === 3 ? 1 : digits === 6 || digits === 8 ? 2 : 0;
  if (each === 0) return null;
  const red = channelAt(written, from, each);
  const green = channelAt(written, from + each, each);
  const blue = channelAt(written, from + each * 2, each);
  return red < 0 || green < 0 || blue < 0 ? null : [red, green, blue];
}

/** A hex colour as `rgba()` at an opacity; a colour written any other way comes back as it was given. */
export function withAlpha(color: string, alpha: number): string {
  const rgb = hexChannels(color);
  return rgb ? `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})` : color;
}

/** The channel written in one hex digit, which stands for two of it, or in two; below nothing where they are no digits. */
function channelAt(written: string, at: number, digits: number): number {
  const high = digitAt(written, at);
  const low = digits === 1 ? high : digitAt(written, at + 1);
  return high < 0 || low < 0 ? -1 : high * 16 + low;
}

/** The number a hex digit stands for; below nothing for anything else. */
function digitAt(written: string, at: number): number {
  const code = written.charCodeAt(at);
  if (code >= 48 && code <= 57) return code - 48;
  const letter = code | 32;
  return letter >= 97 && letter <= 102 ? letter - 87 : -1;
}

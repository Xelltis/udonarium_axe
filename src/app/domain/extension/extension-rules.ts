/** Which extensions may be used in a room: any, only those its game master named, or none. */
export const EXTENSION_MODES = ['any', 'listed', 'none'] as const;
export type ExtensionMode = (typeof EXTENSION_MODES)[number];

export interface ExtensionRules {
  readonly mode: ExtensionMode;
  /** Those named, by their ids. */
  readonly listed: readonly string[];
}

export const OPEN_EXTENSION_RULES: ExtensionRules = { mode: 'any', listed: [] };
const MOST_LISTED = 100;

export function readExtensionRules(written: unknown): ExtensionRules {
  if (typeof written !== 'string' || written === '') return OPEN_EXTENSION_RULES;
  try {
    const { mode, listed } = (JSON.parse(written) ?? {}) as Partial<Record<keyof ExtensionRules, unknown>>;
    return {
      mode: EXTENSION_MODES.find((one) => one === mode) ?? 'none',
      listed: (Array.isArray(listed) ? listed : []).filter((id) => typeof id === 'string').slice(0, MOST_LISTED),
    };
  } catch {
    // Rules that cannot be read were written to hold something back, so nothing is let through by them.
    return { mode: 'none', listed: [] };
  }
}

export function writeExtensionRules({ mode, listed }: ExtensionRules): string {
  return mode === 'any' && listed.length < 1 ? '' : JSON.stringify({ mode, listed });
}

export function mayUseExtension({ mode, listed }: ExtensionRules, id: string): boolean {
  return mode === 'any' || (mode === 'listed' && listed.includes(id));
}

/** How many calls that change something an extension may make in a while, and how long that is. */
export const MOST_CHANGES = 120;
export const CHANGES_WINDOW_MS = 60_000;

/** Counts what an extension changes, so that one gone wild is stopped. */
export class ChangeCount {
  private readonly times: number[] = [];

  /** Whether one more may be made now, which is counted where it may. */
  take(now: number): boolean {
    while (this.times.length > 0 && now - this.times[0] >= CHANGES_WINDOW_MS) this.times.shift();
    if (this.times.length >= MOST_CHANGES) return false;
    this.times.push(now);
    return true;
  }
}

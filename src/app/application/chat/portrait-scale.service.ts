import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { clamp } from '@axe/core/util/clamp';

/** How large one character may stand beside the others, in percent. */
export const CHARACTER_SCALE = { least: 50, most: 150, step: 5 } as const;

/** The size a character stands at where none was set, in percent. */
export const USUAL_CHARACTER_SCALE = 100;

type Scales = Readonly<Record<string, number>>;

/**
 * How large this reader has each character stand beside the others, wherever portraits stand: over a chat, at
 * the foot of the table and in novel mode. What a picture is drawn with round it is the same in all of them.
 *
 * Kept in this browser by the characters' names, which a room read in again keeps where a piece's
 * identifier is new. How large a character stands for everyone in the room is its own (see
 * `portraitScaleOf` of `portrait-folders`), and goes on top of this.
 */
@Injectable({ providedIn: 'root' })
export class PortraitScaleService {
  private readonly scales = signal<Scales>(readScales());

  /** How large the characters of a name stand, in percent: 100 where none was set. */
  scaleOf(name: string): number {
    const scales = this.scales();
    return Object.hasOwn(scales, name) ? scales[name] : USUAL_CHARACTER_SCALE;
  }

  /** The names of the characters given another size than the usual one, in the order they were. */
  names(): string[] {
    return Object.keys(this.scales());
  }

  /** Sets how large the characters of a name stand, in percent. */
  setScaleOf(name: string, percent: number): void {
    this.scales.update((scales) => pickScales({ ...scales, [name]: percent }));
    writeLocal(STORAGE_KEYS.portraitScales, JSON.stringify(this.scales()));
  }
}

/** The sizes kept; a browser that has kept none here yet has them from the settings of novel mode, which held them first. */
function readScales(): Scales {
  const own = parsed(readLocal(STORAGE_KEYS.portraitScales));
  if (own !== null) return pickScales(own);
  const novel = parsed(readLocal(STORAGE_KEYS.visualNovelSettings)) as { portraitScales?: unknown } | null;
  return pickScales(novel?.portraitScales);
}

function parsed(raw: string | null): unknown {
  try {
    return JSON.parse(raw ?? 'null');
  } catch {
    return null;
  }
}

/** The sizes of the characters given one, by name, passing over whatever is none. */
function pickScales(value: unknown): Scales {
  if (!value || typeof value !== 'object') return {};
  const scales = Object.entries(value).map(([name, scale]) => [name, pickScale(scale)] as const);
  return Object.fromEntries(scales.filter(([, scale]) => scale !== USUAL_CHARACTER_SCALE));
}

function pickScale(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return USUAL_CHARACTER_SCALE;
  return clamp(Math.round(value), CHARACTER_SCALE.least, CHARACTER_SCALE.most);
}

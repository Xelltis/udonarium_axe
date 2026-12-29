/** Something that goes with a role, by its identifier, and by its name where that finds nothing. */
export interface HandoutThing {
  readonly identifier: string;
  readonly name: string;
}

/** What of a role is not for everybody. */
export interface HandoutKept {
  readonly back: string;
  readonly image: string;
  /** The pieces and cards its player is given with it. */
  readonly things: readonly HandoutThing[];
  /** The name of whoever it is meant for, as somebody planned it elsewhere; nobody is given it for that. */
  readonly planned: string;
}

/** What the player of a role is told of it: its back, without what else is planned for it. */
export type HandoutBack = Pick<HandoutKept, 'back' | 'image'>;

export const NOTHING_KEPT: HandoutKept = { back: '', image: '', things: [], planned: '' };

const LONGEST_WORDS = 8000;
const LONGEST_NAME = 100;
const MOST_THINGS = 30;

export function isAnythingKept({ back, image, things, planned }: HandoutKept): boolean {
  return back !== '' || image !== '' || things.length > 0 || planned !== '';
}

export function hasBackIn({ back, image }: HandoutBack): boolean {
  return back.trim() !== '' || image !== '';
}

/** Reads what is kept of a role as another seat or a file gives it; null for what is nothing of the kind. */
export function readKept(value: unknown): HandoutKept | null {
  if (typeof value !== 'object' || value === null) return null;
  const { back, image, things, planned } = value as Record<string, unknown>;
  return {
    back: wordsOf(back, LONGEST_WORDS),
    image: wordsOf(image, LONGEST_NAME),
    things: (Array.isArray(things) ? things : []).slice(0, MOST_THINGS).flatMap((thing) => readThing(thing) ?? []),
    planned: wordsOf(planned, LONGEST_NAME),
  };
}

function readThing(value: unknown): HandoutThing | null {
  if (typeof value !== 'object' || value === null) return null;
  const { identifier, name } = value as Record<string, unknown>;
  const read = { identifier: wordsOf(identifier, LONGEST_NAME), name: wordsOf(name, LONGEST_NAME) };
  return read.identifier || read.name ? read : null;
}

function wordsOf(value: unknown, most: number): string {
  return typeof value === 'string' ? value.slice(0, most) : '';
}

import type { Battle } from '@axe/domain/rules5e/battle';
import type { Use } from '@axe/domain/rules5e/blows';
import { COMPASS, type CompassWay } from '@axe/domain/rules5e/compelled';
import { ruledSpell, type WaterRuled } from '@axe/domain/rules5e/ruled-water';
import { type Spell, spellInWay } from '@axe/domain/rules5e/rules-data';

/** How many feet there are between one size or height to choose and the next. */
const STEP = 5;
/** What of the ways in the key of a use tells what its caster has settled of the water it rules, before a colon. */
const SETTLES = ['wide', 'rise', 'runs'] as const;
/** The sizes of area one who goes by itself thinks of, as shares of the largest there is. */
const THOUGHT_OF = [1, 0.6, 0.4, 0.2];

/** One of those there are to choose, whether it is that, and the key of the same use with it. */
interface WaterChoice<T> {
  readonly is: T;
  readonly isOn: boolean;
  readonly key: string;
}

/**
 * What there is to settle of a spell that rules water before it is cast: how many feet long the sides of its area are,
 * how many the water rises, and which way it runs; none of what its way of being cast, or a later turn, settles
 * already.
 */
export interface WaterChoices {
  readonly sizes: readonly WaterChoice<number>[];
  readonly rises: readonly WaterChoice<number>[];
  readonly ways: readonly WaterChoice<CompassWay>[];
}

/** Whether one of the ways in the key of a use tells what its caster has settled of the water it rules. */
export function isOfWater(id: string): boolean {
  return SETTLES.some((one) => id.startsWith(`${one}:`));
}

/** What of the key of a use tells what its caster has settled of the water it rules. */
export function waterIdsOf({ across, rise, toward }: WaterRuled = {}): string[] {
  return [
    ...(across === undefined ? [] : [`wide:${across}`]),
    ...(rise === undefined ? [] : [`rise:${rise}`]),
    ...(toward ? [`runs:${toward}`] : []),
  ];
}

/** The numbers there are to choose from the most there may be down to the least. */
function stepsDown(most: number, least = STEP): number[] {
  return Array.from({ length: Math.floor((most - least) / STEP) + 1 }, (_, nth) => most - nth * STEP);
}

/** What there is to choose from of a spell that rules water, as its book has it in one of its ways. */
function rangeOf(spell: Spell): { sizes: number[]; rises: number[]; ways: readonly CompassWay[] } {
  const { tide, area } = spell;
  return {
    sizes: tide && area?.size ? stepsDown(area.size, tide.least) : [],
    rises: tide?.rise ? stepsDown(tide.rise) : [],
    ways: tide?.does === 'runs' ? COMPASS : [],
  };
}

/** The spell a use casts as its book has it in the way it is cast, with nothing of it settled. */
function writtenOf(battle: Battle, { cast }: Use): Spell | undefined {
  const found = cast?.spell.tide && battle.spellOf(cast.spell.id);
  return found ? spellInWay(found, cast?.way) : undefined;
}

/**
 * A use that rules water as the ways in its key settle it, as near to what they tell as its book lets it be: what does
 * not go with the way it is cast tells nothing, nor does how large its area is once that lies somewhere.
 */
export function settledUse(battle: Battle, use: Use, ids: readonly string[]): Use {
  const { cast } = use;
  const written = writtenOf(battle, use);
  if (!cast || !written) return use;
  const { sizes, rises, ways } = rangeOf(written);
  const told = (as: (typeof SETTLES)[number]): string | undefined =>
    ids.find((id) => id.startsWith(`${as}:`))?.slice(as.length + 1);
  const nearest = (of: readonly number[], to: string | undefined): number | undefined =>
    to === undefined || !Number.isFinite(Number(to)) ? undefined : (of.find((one) => one <= Number(to)) ?? of.at(-1));
  const across = use.standing ? undefined : nearest(sizes, told('wide'));
  const rise = nearest(rises, told('rise'));
  const toward = ways.find((one) => one === told('runs'));
  const water: WaterRuled = {
    ...(across === undefined ? {} : { across }),
    ...(rise === undefined ? {} : { rise }),
    ...(toward ? { toward } : {}),
  };
  return Object.keys(water).length < 1
    ? use
    : { ...use, cast: { ...cast, spell: ruledSpell(cast.spell, water), water } };
}

/** What there is to settle of the water a use rules, each with the key that `keyOf` makes of the same use with it. */
export function waterChoicesOf(
  battle: Battle,
  use: Use,
  keyOf: (ids: readonly string[]) => string
): WaterChoices | null {
  const written = writtenOf(battle, use);
  const spell = use.cast?.spell;
  if (!written || !spell) return null;
  const { sizes, rises, ways } = rangeOf(written);
  const water = use.cast?.water ?? {};
  const as = (more: WaterRuled): string => keyOf(waterIdsOf({ ...water, ...more }));
  const [size, rise] = [spell.area?.size, spell.tide?.rise];
  const toward = spell.tide?.toward ?? COMPASS[0];
  const found: WaterChoices = {
    sizes: use.standing ? [] : sizes.map((is) => ({ is, isOn: is === size, key: as({ across: is }) })),
    rises: rises.map((is) => ({ is, isOn: is === rise, key: as({ rise: is }) })),
    ways: ways.map((is) => ({ is, isOn: is === toward, key: as({ toward: is }) })),
  };
  return found.sizes.length + found.rises.length + found.ways.length > 0 ? found : null;
}

/** What one who goes by itself thinks of settling of a spell that rules water, the most of all of it first. */
export function waterThoughtOf(spell: Spell): WaterRuled[] {
  const { sizes, rises } = rangeOf(spell);
  if (sizes.length < 1) return [{}];
  const across = [...new Set(THOUGHT_OF.map((share) => sizes.find((one) => one <= sizes[0] * share) ?? sizes[0]))];
  const heights = rises.length > 0 ? [rises[0], rises[Math.floor(rises.length / 2)]] : [undefined];
  return across.flatMap((one) => heights.map((rise): WaterRuled => ({ across: one, ...(rise ? { rise } : {}) })));
}

import type { Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf } from '@axe/domain/rules5e/battle';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';

/** The language that stands for every one there is, for one that understands them all. */
export const ALL_TONGUES = 'all';

/** Every language the books name, as creatures are told of by them. */
export const TONGUES = [
  ALL_TONGUES,
  'common',
  'common-sign',
  'abyssal',
  'blink-dog',
  'celestial',
  'deep-speech',
  'draconic',
  'druidic',
  'dwarvish',
  'elvish',
  'giant',
  'giant-eagle',
  'giant-elk',
  'giant-owl',
  'gnoll',
  'gnomish',
  'goblin',
  'halfling',
  'infernal',
  'orc',
  'otyugh',
  'primordial',
  'sahuagin',
  'sphinx',
  'sylvan',
  'thieves-cant',
  'undercommon',
  'winter-wolf',
  'worg',
] as const;

/** One of the languages the books name. */
export type Tongue = (typeof TONGUES)[number];

/** The languages the books call standard, but for Common, which each knows. */
export const STANDARD_TONGUES: Readonly<Record<RulesEdition, readonly Tongue[]>> = {
  '5.1': ['dwarvish', 'elvish', 'giant', 'gnomish', 'goblin', 'halfling', 'orc'],
  '5.2.1': ['common-sign', 'draconic', 'dwarvish', 'elvish', 'giant', 'gnomish', 'goblin', 'halfling', 'orc'],
};

/** The rest of those they list: the exotic ones of the older book, and the rare ones of the newer. */
export const RARE_TONGUES: Readonly<Record<RulesEdition, readonly Tongue[]>> = {
  '5.1': ['abyssal', 'celestial', 'deep-speech', 'draconic', 'infernal', 'primordial', 'sylvan', 'undercommon'],
  '5.2.1': [
    'abyssal',
    'celestial',
    'deep-speech',
    'druidic',
    'infernal',
    'primordial',
    'sylvan',
    'thieves-cant',
    'undercommon',
  ],
};

/** The languages a fighter understands as it is now: none where something on it keeps it from understanding any. */
export function tonguesOf(fighter: Fighter): readonly string[] {
  return boonsOf(fighter).some((boon) => boon.noTongue) ? [] : (fighter.creature.tongues ?? []);
}

/** Whether two are linked mind to mind by the same spell of the same one (see `BoonGiven.linked`). */
function isLinked({ effects }: Fighter, other: Fighter): boolean {
  return effects.some(
    ({ name, from, boon }) =>
      boon?.linked && other.effects.some((one) => one.boon?.linked && one.name === name && one.from === from)
  );
}

/** Whether what lies on one has it speak with another: with any that has a language, or with one of a kind. */
function speaksWith(one: Fighter, other: Fighter): boolean {
  return boonsOf(one).some(({ tongues }) => {
    if (tongues === undefined || tongues === 'heard') return false;
    return tongues === 'all' ? tonguesOf(other).length > 0 : countsAsOneOf(other.creature, tongues);
  });
}

/** Whether one understands whatever is said to it, in any language (see `BoonGiven.tongues`). */
function hearsAll(one: Fighter): boolean {
  return boonsOf(one).some(({ tongues }) => tongues === 'heard' || tongues === 'all');
}

/**
 * Whether two understand one another in some language: one both know, or any at all of the one's where the other knows
 * them all; or by magic that has one speak with the other, links them, or has the other understand all it is told.
 */
export function sharesTongue(one: Fighter, other: Fighter): boolean {
  if (isLinked(one, other) || speaksWith(one, other) || speaksWith(other, one) || hearsAll(other)) return true;
  const [mine, theirs] = [tonguesOf(one), tonguesOf(other)];
  if (mine.length < 1 || theirs.length < 1) return false;
  return mine.includes(ALL_TONGUES) || theirs.includes(ALL_TONGUES) || mine.some((tongue) => theirs.includes(tongue));
}

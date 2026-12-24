import { byProficiency, CON, type Feature, has, type Numbers, plus } from '@axe/domain/rules5e/adventurer-kit';
import { castOfFeature } from '@axe/domain/rules5e/feature-spells';
import { FIRES_BURN, FROSTS_CHILL, HILLS_TUMBLE, STORMS_THUNDER } from '@axe/domain/rules5e/giant-boons';
import type { People, PeopleDeeds } from '@axe/domain/rules5e/origins/origin-kit';
import type { CreatureAction, SmallAction } from '@axe/domain/rules5e/rules-data';

/** The giants a goliath may be descended from, each of which hands down a boon of its own. */
export const GIANTS = ['cloud', 'fire', 'frost', 'hill', 'stone', 'storm'] as const;
export type Giant = (typeof GIANTS)[number];

const CLOUDS_JAUNT = 'Cloud’s Jaunt';
const LARGE_FORM = 'Large Form';
/** What a goliath walks in a turn. */
const STRIDE = 35;
/** The level from which a goliath may grow. */
const GROWN_AT = 5;
/** What the words of a boon say of how often it is there. */
const AS_OFTEN = 'as often between two long rests as its proficiency bonus';

const BUILDS = has(
  'Powerful Build',
  'Advantage on the ability checks it makes to end a grapple. For what it can carry it counts as a size larger.',
  'breaksFree'
);

/** What the boon of its ancestry does by itself, or the words of it, for those that are no action of their own. */
const BOONS: Readonly<Record<Giant, readonly Feature[]>> = {
  cloud: [],
  fire: [
    has(
      'Fire’s Burn',
      `When it hits with an attack roll and deals damage, it can deal the target 1d10 fire damage more, ${AS_OFTEN}.`
    ),
  ],
  frost: [
    has(
      'Frost’s Chill',
      `When it hits with an attack roll and deals damage, it can deal the target 1d6 cold damage more and slow it by 10 feet until its own next turn, ${AS_OFTEN}.`
    ),
  ],
  hill: [
    has(
      'Hill’s Tumble',
      `When it hits a large or smaller creature with an attack roll and deals damage, it can knock it prone, ${AS_OFTEN}.`
    ),
  ],
  stone: [
    has(
      'Stone’s Endurance',
      `When it takes damage it can use its reaction to take 1d12 + its constitution modifier off it, ${AS_OFTEN}.`,
      undefined,
      1,
      {
        scale: (level, mod) => ({
          perDay: byProficiency(level),
          lessens: { dice: `1d12${plus(mod[CON])}`, of: 'harm' },
        }),
      }
    ),
  ],
  storm: [
    has(
      'Storm’s Thunder',
      `When a creature within 60 feet damages it, it can use its reaction to deal that creature 1d8 thunder damage, ${AS_OFTEN}.`
    ),
  ],
};

/** The goliaths descended from one of the giants. */
export function goliathOf(giant: Giant): People {
  return {
    walk: STRIDE,
    tags: ['goliath'],
    features: [BUILDS, ...BOONS[giant]],
    deeds: (numbers) => deedsOf(giant, numbers),
  };
}

/**
 * What a goliath may do that its calling does not give it: what the boon of its ancestry does, as many times as its
 * proficiency bonus, and growing once it is far enough along.
 */
function deedsOf(giant: Giant, { skill, level }: Numbers): PeopleDeeds {
  const often = { perDay: skill };
  const jaunt: SmallAction = {
    kind: 'step',
    name: CLOUDS_JAUNT,
    text: `As a bonus action it teleports up to 30 feet to an unoccupied space it can see, ${AS_OFTEN}.`,
    distance: 30,
    ...often,
  };
  const boons: Record<Giant, CreatureAction[]> = {
    cloud: [jaunt],
    fire: [castOfFeature('Fire’s Burn', FIRES_BURN, often)],
    frost: [castOfFeature('Frost’s Chill', FROSTS_CHILL, often)],
    hill: [castOfFeature('Hill’s Tumble', HILLS_TUMBLE, often)],
    stone: [],
    storm: [],
  };
  const grows: SmallAction = {
    kind: 'gives',
    name: LARGE_FORM,
    text: 'Once between two long rests, as a bonus action, it grows large where there is the space for it, for 10 minutes or until it ends that: it has advantage on strength checks and its speed is 10 feet more as long.',
    perDay: 1,
    lasts: 100,
    gives: { grows: 'large', checksWell: ['str'], speed: 10 },
  };
  const shrinks: SmallAction = {
    kind: 'ends',
    name: 'End Large Form',
    text: 'It is as large as it was before again. It takes no action.',
    ends: [LARGE_FORM],
    free: true,
  };
  return {
    bonus: [...boons[giant], ...(level >= GROWN_AT ? [grows, shrinks] : [])],
    reactions: giant === 'storm' ? [castOfFeature('Storm’s Thunder', STORMS_THUNDER, often)] : [],
  };
}

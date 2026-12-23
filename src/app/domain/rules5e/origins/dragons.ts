import { CON, type Feature, has, type Numbers, stepsAt } from '@axe/domain/rules5e/adventurer-kit';
import type { ChoiceSheet, ClassPicks } from '@axe/domain/rules5e/class-choices';
import type { PeopleDeeds } from '@axe/domain/rules5e/origins/origin-kit';
import type { Ability, DamageKind, RulesEdition, SaveAction, SmallAction } from '@axe/domain/rules5e/rules-data';

/** The kinds of dragon there are that people come of, each with what it breathes and, by the older rules, how. */
const DRAGONS = {
  'red-dragon': { breathes: 'fire', save: 'dex', shape: 'cone' },
  'black-dragon': { breathes: 'acid', save: 'dex', shape: 'line' },
  'blue-dragon': { breathes: 'lightning', save: 'dex', shape: 'line' },
  'brass-dragon': { breathes: 'fire', save: 'dex', shape: 'line' },
  'bronze-dragon': { breathes: 'lightning', save: 'dex', shape: 'line' },
  'copper-dragon': { breathes: 'acid', save: 'dex', shape: 'line' },
  'gold-dragon': { breathes: 'fire', save: 'dex', shape: 'cone' },
  'green-dragon': { breathes: 'poison', save: 'con', shape: 'cone' },
  'silver-dragon': { breathes: 'cold', save: 'con', shape: 'cone' },
  'white-dragon': { breathes: 'cold', save: 'con', shape: 'cone' },
} as const satisfies Readonly<Record<string, Dragon>>;

/** What somebody has of the dragons it comes of. */
export interface Dragon {
  readonly breathes: DamageKind;
  readonly save: Ability;
  readonly shape: 'cone' | 'line';
}

/** The choice of the dragons a dragonborn comes of. */
export const ANCESTRY = 'draconic-ancestry';

const BREATH_WEAPON = 'Breath Weapon';
/** The level from which the wings of a dragonborn of the newer rules carry it. */
const FLIES_AT = 5;

/** The choice of the dragons somebody comes of, the red ones where nothing is said. */
export function dragonChoice(id: string, edition: RulesEdition): ChoiceSheet {
  return { id, from: 1, edition, of: Object.keys(DRAGONS) };
}

/** What somebody has of the dragons it chose by a choice of that name. */
export function dragonOf(picks: ClassPicks, id: string): Dragon {
  const chosen = Object.entries(DRAGONS).find(([one]) => one === picks[id]);
  return chosen ? chosen[1] : DRAGONS['red-dragon'];
}

/** What a dragonborn has about it by either edition, and by the newer. */
export const OF_DRAGONS: Feature = has(
  'Draconic Ancestry',
  'It breathes what the dragons it comes of do, and has resistance to that kind of damage. Already counted in.'
);
export const FLIES_AS_DRAGONS: Feature = has(
  'Draconic Flight',
  'Once between two long rests, as a bonus action, it grows wings and flies at its speed for 10 minutes, or until it is incapacitated or retracts them.',
  undefined,
  FLIES_AT
);

/** What the breath of a dragonborn does, however far it goes. */
function breathOf({ edition, mod, skill, picks }: Numbers, dice: string): Omit<SaveAction, 'name' | 'text' | 'area'> {
  const { breathes, save } = dragonOf(picks, ANCESTRY);
  return {
    kind: 'save',
    save: edition === '5.2.1' ? 'dex' : save,
    dc: 8 + skill + mod[CON],
    half: true,
    fail: { damage: [{ dice, type: breathes }] },
  };
}

/** What a dragonborn of the older rules does: it breathes, with an action, in the one shape its ancestry has. */
export function deedsOfDragonsOlder(numbers: Numbers): PeopleDeeds {
  const { shape } = dragonOf(numbers.picks, ANCESTRY);
  const breath: SaveAction = {
    ...breathOf(numbers, `${2 + stepsAt(numbers.level, [6, 11, 16])}d6`),
    name: BREATH_WEAPON,
    text: 'It breathes out what the dragons it comes of do: those in the way of it take damage of that kind, half as much on a saving throw made.',
    area: shape === 'cone' ? { shape, size: 15 } : { shape, size: 30, width: 5 },
    perDay: 1,
    shortRest: 'all',
  };
  return { actions: [breath] };
}

/**
 * What a dragonborn of the newer rules does: it breathes in place of one attack, in either of two shapes, out of the
 * same uses; and far enough along it grows wings.
 */
export function deedsOfDragonsNewer(numbers: Numbers): PeopleDeeds {
  const { level, skill } = numbers;
  const breath = breathOf(numbers, `${1 + stepsAt(level, [5, 11, 17])}d10`);
  const store = { pool: BREATH_WEAPON, perDay: skill };
  const breaths: SaveAction[] = [
    {
      ...breath,
      name: `${BREATH_WEAPON} (Cone)`,
      text: 'In place of one of its attacks it breathes out what the dragons it comes of do in a cone of 15 feet: those in it take damage of that kind, half as much on a dexterity saving throw made.',
      area: { shape: 'cone', size: 15 },
      ...store,
    },
    {
      ...breath,
      name: `${BREATH_WEAPON} (Line)`,
      text: 'In place of one of its attacks it breathes out what the dragons it comes of do in a line of 30 feet that is 5 feet wide: those in it take damage of that kind, half as much on a dexterity saving throw made.',
      area: { shape: 'line', size: 30, width: 5 },
      ...store,
    },
  ];
  const wings: SmallAction = {
    kind: 'gives',
    name: 'Draconic Flight',
    text: 'It grows wings as a bonus action and flies at its speed for 10 minutes, or until it is incapacitated or retracts them.',
    lasts: 100,
    gives: { fly: 'speed', whileUp: true },
    perDay: 1,
  };
  const folds: SmallAction = {
    kind: 'ends',
    name: 'Retract Wings',
    text: 'It retracts its wings, which takes no action.',
    ends: [wings.name],
    free: true,
  };
  return {
    actions: breaths,
    swaps: breaths.map(({ name }) => name),
    ...(level >= FLIES_AT ? { bonus: [wings, folds] } : {}),
  };
}

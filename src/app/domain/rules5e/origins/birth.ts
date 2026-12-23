import type { Feature, Numbers } from '@axe/domain/rules5e/adventurer-kit';
import { type ChoicesMade, chooseBySheet } from '@axe/domain/rules5e/class-choices';
import {
  type BornAs,
  type ByEdition,
  type FeatOfBirth,
  PAST,
  type Past,
  PEOPLE,
  type People,
  type PeopleDeeds,
} from '@axe/domain/rules5e/origins/origin-kit';
import { PASTS } from '@axe/domain/rules5e/origins/pasts';
import { PEOPLES_NEWER } from '@axe/domain/rules5e/origins/peoples-newer';
import { PEOPLES_OLDER } from '@axe/domain/rules5e/origins/peoples-older';
import type { BornPractice } from '@axe/domain/rules5e/proficiencies';
import { FEATS } from '@axe/domain/rules5e/roles/feats';
import type {
  Creature,
  CreatureAction,
  CreatureSize,
  CreatureTrait,
  RulesEdition,
} from '@axe/domain/rules5e/rules-data';
import { FOR_GOLD, PAST_GEAR } from '@axe/domain/rules5e/starting-packs';

/** The peoples there are by each edition, by what chooses them. */
export const PEOPLES: ByEdition<People> = { '5.2.1': PEOPLES_NEWER, '5.1': PEOPLES_OLDER };

/** What a past sets one out with as its book tells it. */
const AS_TOLD = 'by-the-book';
/** The choice of the size of one of a people there are both small and larger ones of. */
const SIZE = 'size';
/** The choice of the feat a human of the newer rules has beside that of its past, and what tells that from the other. */
const VERSATILE_FEAT = 'versatile-feat';
const BY_PEOPLE = '~versatile';

/** What somebody is by its birth: its people and its past, and what it chose of either. */
export interface Birth {
  readonly people: People;
  readonly past: Past;
  /** What those go by. */
  readonly origin: NonNullable<Creature['origin']>;
  readonly size: CreatureSize;
  /** What it walks in a turn, before its calling adds to it. */
  readonly walk: number;
  /** What it is proficient with by its people and by its past, in that order. */
  readonly practice: readonly BornPractice[];
  /** The feats it has by its past, and by its people. */
  readonly feats: readonly FeatOfBirth[];
}

/** Has somebody choose its people and its past, and what goes with either, those of its calling where nobody did. */
export function bornOf(made: ChoicesMade, born: BornAs, edition: RulesEdition): Birth {
  const peoples = PEOPLES[edition];
  const pasts: Readonly<Record<string, Past>> = PASTS[edition];
  const peopleId = made.make({ id: PEOPLE, from: 1, of: Object.keys(peoples), drawn: born.people }) ?? born.people;
  const people = peoples[peopleId];
  chooseBySheet(made, people.choices ?? [], 1, edition);
  const { sizes = ['medium'], walk = 30 } = people;
  const size = sizes.length > 1 ? made.make({ id: SIZE, from: 1, of: sizes, are: 'sizes' }) : sizes[0];
  const pastId = made.make({ id: PAST, from: 1, of: Object.keys(pasts), drawn: born.past }) ?? born.past;
  const past = pasts[pastId];
  if (edition === '5.2.1') made.make({ id: PAST_GEAR, from: 1, of: [AS_TOLD, FOR_GOLD] });
  return {
    people,
    past,
    origin: { people: peopleId, past: pastId },
    size: size as CreatureSize,
    walk,
    practice: [people.practice, past.practice].flatMap((one) => (one ? [asBorn(one, born)] : [])),
    feats: [...(past.feat ? [past.feat] : []), ...featOfPeople(made, people, past, born)],
  };
}

/** What a people or a past has somebody be proficient with, what suits its calling first of what it may choose. */
function asBorn({ given, chosen = [] }: BornPractice, { firsts = {} }: BornAs): BornPractice {
  return {
    ...(given ? { given } : {}),
    chosen: chosen.map((one) => ({ ...one, first: [...(firsts[one.id] ?? []), ...one.first] })),
  };
}

/** The feat its people lets somebody choose of those a past comes with, none it has already unless it may have it twice. */
function featOfPeople(made: ChoicesMade, { isVersatile }: People, { feat }: Past, born: BornAs): FeatOfBirth[] {
  if (!isVersatile) return [];
  const open = FEATS['5.2.1'].filter(({ id, kind, repeats }) => kind === 'origin' && (repeats || id !== feat?.id));
  const id = made.make({
    id: VERSATILE_FEAT,
    from: 1,
    of: open.map((one) => one.id),
    are: 'feats',
    drawn: open.find((one) => one.id === born.feat)?.id ?? 'skilled',
  });
  return id === undefined ? [] : [{ id, tag: BY_PEOPLE }];
}

/** What somebody of a level has about it by its birth: what its people gives it told from the rest. */
export function traitsOfBirth(
  { people, past }: Pick<Birth, 'people' | 'past'>,
  { level, mod, picks }: Pick<Numbers, 'level' | 'mod' | 'picks'>
): CreatureTrait[] {
  const traitsOf = (features: readonly Feature[], more: Pick<CreatureTrait, 'of'>): CreatureTrait[] =>
    features
      .filter(({ from }) => level >= from)
      .map(({ trait, scale, chosen }) => ({ ...trait, ...scale?.(level, mod), ...chosen?.(picks), ...more }));
  return [...traitsOf(people.features, { of: 'people' }), ...traitsOf(past.features ?? [], {})];
}

/**
 * All somebody does with an action, with what its people lets it do among it: what may be done in place of one of the
 * attacks of an Attack action is done that way alone by one that attacks more than once with it.
 */
export function actionsWith(
  own: readonly CreatureAction[],
  { actions = [], swaps = [] }: PeopleDeeds
): CreatureAction[] {
  const isSwapped = (one: CreatureAction): boolean => one.kind === 'multi' && one.attackAction === true;
  if (swaps.length < 1 || !own.some(isSwapped)) return [...own, ...actions];
  return [
    ...own.map((one) =>
      one.kind === 'multi' && isSwapped(one)
        ? { ...one, swap: { ...one.swap, of: [...(one.swap?.of ?? []), ...swaps] } }
        : one
    ),
    ...actions.map((one) => (swaps.includes(one.name) ? { ...one, stepOnly: true } : one)),
  ];
}

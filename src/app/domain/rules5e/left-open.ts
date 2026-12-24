import type { Creature, CreatureAction, CreatureSize, RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { ABILITIES, modifierOf, proficiencyOf } from '@axe/domain/rules5e/rules-data';
import { isSkill, SKILLS } from '@axe/domain/rules5e/skills';
import { ALL_TONGUES, STANDARD_TONGUES, TONGUES } from '@axe/domain/rules5e/tongues';
import { grantedWishes } from '@axe/domain/rules5e/wishing';

/** A skill, by its name. */
export type Skill = keyof typeof SKILLS;

/** The language those are taken to speak whose books say only that they speak one, as the older one tells is usual. */
const USUAL = 'common';
/** What it is written as that a creature has learnt to cast Wish, and that it has not. */
const WISHES = 'wishes';
const NO_WISHES = 'no-wishes';
/** The names of the traits that tell of a skill and of wishes left open. */
const TRAINING = 'Training';
const WISHING = 'Wishes';

/** The skills, in the order they are offered in. */
export const EVERY_SKILL = Object.keys(SKILLS) as readonly Skill[];

/** What is settled of a creature out of what its book leaves open (see `LeftOpen`). */
export interface Settled {
  /** Which of its kinds it is, where it comes in any (see `Creature.variants`). */
  readonly kind?: string;
  readonly size?: CreatureSize;
  /** The languages picked for it, besides those its book names. */
  readonly tongues: readonly string[];
  readonly skill?: Skill;
  readonly wishes?: boolean;
}

/** Whether a creature has something its book leaves the game master to settle. */
export function isLeftOpen({ variants, open }: Creature): boolean {
  return open !== undefined || (variants?.length ?? 0) > 0;
}

/** The most languages that may be picked for a creature. */
export function tonguesToPick({ open }: Creature): number {
  const { count = 0 } = open?.tongues ?? {};
  return count === 'any' ? TONGUES.length : count;
}

/** The languages that may be picked for a creature: all there are but for those its book names. */
export function tonguesOffered({ tongues = [], open }: Creature): readonly string[] {
  const isNamed = (one: string): boolean => tongues.includes(one) && !(open?.tongues?.usual && one === USUAL);
  return TONGUES.filter((one) => one !== ALL_TONGUES && !isNamed(one));
}

/**
 * What is settled of a creature by the words written of it, whatever of them makes no sense for it left out: the first
 * of what there is to pick where nothing is said, no language but the usual one, and no wishes.
 */
export function settledOf(creature: Creature, words: readonly string[]): Settled {
  const { variants, open, size } = creature;
  const kind = variants?.length ? (variants.find(({ id }) => words.includes(id)) ?? variants[0]).id : undefined;
  const offered = tonguesOffered(creature);
  const picked = [...new Set(words)].filter((one) => offered.includes(one)).slice(0, tonguesToPick(creature));
  return {
    ...(kind === undefined ? {} : { kind }),
    ...(open?.size ? { size: words.includes(open.size) ? open.size : size } : {}),
    tongues: open?.tongues?.usual && picked.length < 1 ? [USUAL] : picked,
    ...(open?.skill ? { skill: words.find(isSkill) ?? EVERY_SKILL[0] } : {}),
    ...(open?.wishes === undefined ? {} : { wishes: words.includes(WISHES) }),
  };
}

/** Writes what is settled of a creature as the words of it (see `settledOf`). */
export function wordsOfSettled({ kind, size, tongues, skill, wishes }: Settled): string[] {
  return [
    ...(kind === undefined ? [] : [kind]),
    ...(size === undefined ? [] : [size]),
    ...tongues,
    ...(skill === undefined ? [] : [skill]),
    ...(wishes === undefined ? [] : [wishes ? WISHES : NO_WISHES]),
  ];
}

/**
 * What of a creature is settled by a draw from nought up to one: each of its kinds and either of its sizes as likely as
 * another, as many languages as it is to have out of the standard ones its book lists, one skill, and wishes as often as
 * the book says.
 */
export function settledByDraw(creature: Creature, drawn: number, edition: RulesEdition): Settled {
  const { variants = [], open = {}, size, tongues: named = [] } = creature;
  let left = drawn;
  const pick = <T>(of: readonly T[]): T => {
    const at = Math.min(of.length - 1, Math.floor(left * of.length));
    left = left * of.length - at;
    return of[at];
  };
  const kind = variants.length > 0 ? pick(variants).id : undefined;
  const drawnSize = open.size ? pick([size, open.size]) : undefined;
  const { count = 0, usual } = open.tongues ?? {};
  const tongues: string[] = usual ? [USUAL] : [];
  while (count !== 'any' && tongues.length < count) {
    tongues.push(pick(STANDARD_TONGUES[edition].filter((one) => !named.includes(one) && !tongues.includes(one))));
  }
  const skill = open.skill ? pick(EVERY_SKILL) : undefined;
  return {
    ...(kind === undefined ? {} : { kind }),
    ...(drawnSize === undefined ? {} : { size: drawnSize }),
    tongues,
    ...(skill === undefined ? {} : { skill }),
    ...(open.wishes === undefined ? {} : { wishes: left * 100 < open.wishes }),
  };
}

/**
 * A creature with what its book leaves open settled: of that size, understanding those languages, at home in that skill
 * and the better at it, and casting Wish for others or knowing nothing of that. Its spells are out of the book given.
 */
export function withSettled(
  creature: Creature,
  { size, tongues, skill, wishes }: Settled,
  book: readonly Spell[]
): Creature {
  const { open, ...plain } = creature;
  if (!open) return creature;
  const named = (plain.tongues ?? []).filter((one) => !(open.tongues?.usual && one === USUAL));
  const learnt = skill && withSkill(plain, skill);
  const wishing = wishes ? grantedWishes(plain.actions ?? [], book) : [];
  const traits = (learnt ?? plain).traits?.filter(({ name }) => wishes !== false || name !== WISHING);
  return {
    ...plain,
    ...learnt,
    ...(size ? { size } : {}),
    ...(open.tongues ? { tongues: [...named, ...tongues] } : {}),
    ...(traits ? { traits } : {}),
    ...(wishing.length > 0 ? { actions: [...(plain.actions ?? []), ...wishing] satisfies CreatureAction[] } : {}),
  };
}

/** What a creature trained in a skill has otherwise: its bonus to that, what it notices, and the better of two rolls. */
function withSkill(
  { scores, cr, skills, passivePerception, traits = [] }: Omit<Creature, 'open'>,
  skill: Skill
): Pick<Creature, 'skills' | 'passivePerception' | 'traits'> {
  const practised = proficiencyOf(cr);
  return {
    skills: { ...skills, [skill]: modifierOf(scores[ABILITIES.indexOf(SKILLS[skill])]) + practised },
    passivePerception: passivePerception + (skill === 'perception' ? practised : 0),
    traits: traits.map((one) => (one.name === TRAINING ? { ...one, boon: { checksWellAt: [skill] } } : one)),
  };
}

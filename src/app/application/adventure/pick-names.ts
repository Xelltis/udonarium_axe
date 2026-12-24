import { creatureTypeKey } from '@axe/application/adventure/creature-types.service';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import type { TranslateFn } from '@axe/application/i18n/translate.token';
import { ROLE_SHEETS } from '@axe/domain/rules5e/adventurer-features';
import { artOf } from '@axe/domain/rules5e/arts';
import { type ChoiceAsked, type ChoiceKind, KEEP, sortOfChoice } from '@axe/domain/rules5e/class-choices';
import { CREATURE_TYPES } from '@axe/domain/rules5e/creature-types';
import { ANCESTRY } from '@axe/domain/rules5e/origins/dragons';
import { costOf, PEOPLE_RAISES, raisedBy, SCORE, SCORES_BY } from '@axe/domain/rules5e/origins/first-scores';
import { PAST, PEOPLE } from '@axe/domain/rules5e/origins/origin-kit';
import { OWN_PAST } from '@axe/domain/rules5e/origins/pasts';
import { isTool } from '@axe/domain/rules5e/proficiencies';
import { featNamed } from '@axe/domain/rules5e/roles/feats';
import { type Creature, isDamageKind, RULES_EDITIONS, type Spell } from '@axe/domain/rules5e/rules-data';
import { isWeaponId, weaponNameOf } from '@axe/domain/rules5e/weapons';

const GROUP = 'feature.dungeonRun';
/** Everything any calling is taught out of several, by its English name. */
const ARTS = Object.values(ROLE_SHEETS).flatMap(({ arts }) => (arts ? RULES_EDITIONS.flatMap(arts.names) : []));

/** The names of the rules something chosen may go by, which are English till those of a language are there. */
export type PickWords = Pick<RulesWords, 'action' | 'creature' | 'spell' | 'trait'>;

/** Something there is to choose, by what tells it from the rest and what it is called; a spell with its level. */
export interface PickOption {
  readonly id: string;
  readonly name: string;
  readonly level?: number;
}

/** Those of one kind out of what there is to choose, under the name of the kind, or none for those of no kind. */
export interface PickShelf<T extends PickOption = PickOption> {
  readonly name: string;
  readonly options: readonly T[];
}

/** What the choices somebody sets out with are told under, in the order it comes to them. */
export const PICK_GROUPS = ['birth', 'calling', 'scores', 'practice', 'spells'] as const;
export type PickGroup = (typeof PICK_GROUPS)[number];

/** What each choice is told under by its sort, where that does not go by what there is to choose for it. */
const GROUPED: Readonly<Record<string, PickGroup>> = {
  [PEOPLE]: 'birth',
  [ANCESTRY]: 'birth',
  size: 'birth',
  'versatile-feat': 'birth',
  [PAST]: 'birth',
  [SCORES_BY]: 'scores',
  [SCORE]: 'scores',
  [PEOPLE_RAISES]: 'scores',
};
const GROUPED_BY_KIND: Partial<Record<ChoiceKind, PickGroup>> = {
  scores: 'scores',
  raises: 'scores',
  skills: 'practice',
  trades: 'practice',
  tongues: 'practice',
  spells: 'spells',
  callings: 'spells',
  abilities: 'spells',
};

/** What a choice somebody sets out with is told under: what its calling brings where it is of nothing else. */
export function pickGroupOf({ id, are }: Pick<ChoiceAsked, 'id' | 'are'>): PickGroup {
  return GROUPED[sortOfChoice(id)] ?? (are && GROUPED_BY_KIND[are]) ?? 'calling';
}

/** Some things to choose, laid out by their kinds: the spells of each level together, and what is no spell before. */
export function shelvesOf<T extends PickOption>(options: readonly T[], t: TranslateFn): PickShelf<T>[] {
  const levels = [...new Set(options.map(({ level }) => level ?? -1))].sort((a, b) => a - b);
  const nameOf = (level: number): string =>
    level < 0 ? '' : level > 0 ? t(`${GROUP}.hand.slot`, { level }) : t(`${GROUP}.hand.cantrips`);
  return levels.map((level) => ({
    name: nameOf(level),
    options: options.filter((one) => (one.level ?? -1) === level),
  }));
}

/** Some of what there is to choose, each called by its name (see `pickNameOf`), and a spell with its level. */
export function pickOptionsOf(
  options: readonly string[],
  are: ChoiceKind | undefined,
  t: TranslateFn,
  words: PickWords,
  spellOf: (id: string) => Pick<Spell, 'level'> | undefined
): PickOption[] {
  return options.map((id) => {
    const level = are === 'spells' ? spellOf(id)?.level : undefined;
    return { id, name: pickNameOf(id, are, t, words), ...(level === undefined ? {} : { level }) };
  });
}

/** What a choice of an adventurer is called by. */
type Labelled = Pick<ChoiceAsked, 'id' | 'group' | 'nth' | 'about' | 'worth' | 'ability' | 'calling'>;

/**
 * What one of the choices of an adventurer is called, whichever of several of its sort it is, with the calling it comes
 * with where the adventurer follows more than one.
 */
export function pickLabelOf({ id, group, nth, about, worth, ability, calling }: Labelled, t: TranslateFn): string {
  const label = t(`${GROUP}.pick.label.${sortOfChoice(group ?? id)}`, {
    number: nth ?? '',
    about: about ? t(`${GROUP}.role.${about}`) : '',
    worth: worth ?? '',
    ability: ability ? t(`${GROUP}.rules.ability.${ability}`) : '',
  });
  return ofCalling(label, calling, t);
}

/** What something is called that belongs to one calling of somebody who follows several, with that; and as it is else. */
export function ofCalling(what: string, calling: string | undefined, t: TranslateFn): string {
  return calling === undefined ? what : t(`${GROUP}.pick.ofCalling`, { what, calling: t(`${GROUP}.role.${calling}`) });
}

/** The callings of an adventurer, each with the level it has in that, or the one it follows. */
export function callingsTold({ id, cr, callings }: Pick<Creature, 'id' | 'cr' | 'callings'>, t: TranslateFn): string {
  return Object.entries(callings ?? { [id]: cr })
    .map(([calling, level]) => t(`${GROUP}.sheet.callingIs`, { calling: t(`${GROUP}.role.${calling}`), level }))
    .join(t(`${GROUP}.sheet.dot`));
}

/**
 * What something an adventurer chooses is called: a spell, a creature, a feat, a skill or a weapon by the name of that,
 * something it is taught with what it is taken for, and two things chosen as one by the names of both.
 */
export function pickNameOf(
  option: string,
  are: ChoiceKind | undefined,
  t: TranslateFn,
  words?: Partial<PickWords>
): string {
  const own = (): string => t(`${GROUP}.pick.of.${option}`);
  if (option === KEEP) return own();
  switch (are) {
    case 'spells':
      return words?.spell?.(option) ?? option;
    case 'creatures':
      return words?.creature?.({ id: option, name: option }) ?? option;
    case 'callings':
      return t(`${GROUP}.role.${option}`);
    case 'skills':
      return t(`${GROUP}.rules.${isTool(option) ? 'tool' : 'skill'}.${option}`);
    case 'tongues':
      return t(`${GROUP}.sheet.tongue.${option}`);
    case 'trades':
      return pickNameOf(option, isTool(option) ? 'skills' : 'tongues', t, words);
    case 'sizes':
      return t(`${GROUP}.rules.size.${option}`);
    case 'scores':
      return t(`${GROUP}.pick.costs`, { score: option, cost: costOf(option) ?? 0 });
    case 'raises': {
      const [two, one] = raisedBy(option).map((ability) => t(`${GROUP}.rules.ability.${ability}`));
      return one === undefined ? own() : t(`${GROUP}.pick.raisesBy`, { two, one });
    }
    case 'abilities':
      return t(`${GROUP}.rules.ability.${option}`);
    case 'feats': {
      const feat = featNamed(option);
      return feat === undefined ? own() : (words?.trait?.(feat) ?? feat);
    }
    case 'arts': {
      const art = artOf(option, ARTS);
      if (!art) return own();
      const what = words?.trait?.(art.name) ?? art.name;
      if (art.of === undefined) return what;
      return t(`${GROUP}.pick.for`, { what, of: pickNameOf(art.of, featNamed(art.of) ? 'feats' : 'spells', t, words) });
    }
  }
  const [one, other] = option.split('+');
  if (other !== undefined)
    return t(`${GROUP}.pick.both`, {
      one: pickNameOf(one, undefined, t, words),
      other: pickNameOf(other, undefined, t, words),
    });
  if (isWeaponId(option)) return words?.action?.(weaponNameOf(option)) ?? weaponNameOf(option);
  if (isDamageKind(option)) return t(`${GROUP}.rules.damage.${option}`);
  const type = CREATURE_TYPES.find((kind) => kind === option);
  return type ? t(creatureTypeKey(type)) : own();
}

/** What an adventurer is by its birth, as it is told of: its people, and its past where that has a name. */
export function originOf({ people, past }: NonNullable<Creature['origin']>, t: TranslateFn): string {
  const [one, other] = [people, past].map((id) => pickNameOf(id, undefined, t));
  return past === OWN_PAST ? one : t(`${GROUP}.sheet.originIs`, { people: one, past: other });
}

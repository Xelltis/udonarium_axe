import type { Fighter } from '@axe/domain/rules5e/battle';
import { abilityOfSkill } from '@axe/domain/rules5e/gear-kit';
import type { Creature, CreatureAction, ShapeKept } from '@axe/domain/rules5e/rules-data';
import { ABILITIES, modifierOf } from '@axe/domain/rules5e/rules-data';
import { keptInShape } from '@axe/domain/rules5e/wild-shapes';

/** What a creature keeps that changes itself into another of the books, and no druid does (see `keptByChange`). */
export type KeptByChange = Exclude<ShapeKept, 'calling' | 'people'>;

/** Whether what somebody keeps in a shape is what one that changes by itself does, and not what a druid does. */
export function isKeptByChange(keeps: ShapeKept): keeps is KeptByChange {
  return keeps !== 'calling' && keeps !== 'people';
}

/** Whether a fighter is in a shape it took as a druid does. */
export function isInWildShape({ form }: Pick<Fighter, 'form'>): boolean {
  return form?.keeps !== undefined && !isKeptByChange(form.keeps);
}

/** The abilities a couatl and a deva have of the shape they take: strength and dexterity. */
const OF_THE_BODY = [0, 1];

const both = <T>(one: readonly T[] = [], other: readonly T[] = []): T[] => [...new Set([...one, ...other])];

/** What some of a creature's lists comes to with what another has of them that it lacks, by their names. */
function lacking<T extends { name: string }>(own: readonly T[] = [], more: readonly T[] = []): T[] {
  return [...own, ...more.filter(({ name }) => !own.some((one) => one.name === name))];
}

function isChange({ kind }: CreatureAction): boolean {
  return kind === 'changes';
}

function isBite({ kind, name }: CreatureAction): boolean {
  return kind === 'attack' && name === 'Bite';
}

/**
 * What a creature keeps of its own as it changes itself into one of the books besides its mind: by the newer rules what
 * it is practised at, its kind, its hit points and hit dice, and its spells (`spells`); by the older, a dragon what it
 * is practised at, its Legendary Resistance and the change itself; and a couatl or a deva everything but its armour
 * class, how it moves, its strength and dexterity, and a couatl its other actions, but for its bite in a shape that
 * bites, or a deva its senses, gaining what of the new shape it lacks. What no creature gains is the legendary actions
 * of the shape, but for one a spell of the newer rules turns (see `ShapeAsked.legendary`).
 *
 * What a spell lets one it turns keep: by the newer rules its hit points and hit dice alone (`hitDice`), or its kind
 * besides (`kind`); and by the older all its features and what it is practised at, whichever bonus is the better, the
 * special senses of the shape being all it has (`features`).
 */
export function keptByChange(
  own: Creature,
  form: Creature,
  scores: readonly number[],
  keeps: KeptByChange
): Partial<Creature> {
  if (keeps === 'couatl' || keeps === 'deva') return wholeBut(own, form, keeps);
  const { type, hp, hitDice } = own.bare ?? own;
  if (keeps === 'hitDice' || keeps === 'kind') return { hp, hitDice, ...(keeps === 'kind' ? { type } : {}) };
  if (keeps === 'features') return keptInShape(own, form, scores, 'people');
  const { saves, skills, tools, passivePerception, everySave } = keptInShape(own, form, scores, 'calling');
  const practised = {
    saves,
    skills,
    ...(tools ? { tools } : {}),
    passivePerception,
    ...(everySave === undefined ? {} : { everySave }),
  };
  if (keeps === 'spells') {
    const spells = (own.actions ?? []).filter(({ kind }) => kind === 'spells');
    return { ...practised, type, hp, hitDice, actions: [...(form.actions ?? []), ...spells] };
  }
  const steeled = (own.traits ?? []).filter(({ does }) => does === 'legendaryResistance');
  return {
    ...practised,
    traits: [...(form.traits ?? []), ...steeled],
    actions: [...(form.actions ?? []), ...(own.actions ?? []).filter(isChange)],
    ...(steeled.length > 0 && own.lair ? { lair: own.lair } : {}),
  };
}

/** What a couatl or a deva is in the shape of another creature (see `keptByChange`). */
function wholeBut(own: Creature, form: Creature, keeps: 'couatl' | 'deva'): Partial<Creature> {
  const scores = own.scores.map((score, at) => (OF_THE_BODY.includes(at) ? form.scores[at] : score));
  const shifted = (bonus: number, at: number): number => bonus + modifierOf(scores[at]) - modifierOf(own.scores[at]);
  const mine = Object.entries(own.skills ?? {}).map(([skill, bonus]): [string, number] => [
    skill,
    shifted(bonus, ABILITIES.indexOf(abilityOfSkill(skill))),
  ]);
  const actions = own.actions ?? [];
  const bites = (form.actions ?? []).some(isBite);
  const kept = keeps === 'deva' ? actions : actions.filter((one) => isChange(one) || (bites && isBite(one)));
  return {
    type: own.type,
    ...(own.tags ? { tags: own.tags } : {}),
    scores,
    saves: own.saves.map(shifted),
    skills: { ...form.skills, ...Object.fromEntries(mine) },
    passivePerception: Math.max(own.passivePerception, form.passivePerception),
    senses: keeps === 'deva' ? form.senses : { ...form.senses, ...own.senses },
    resists: both(own.resists, form.resists),
    immune: both(own.immune, form.immune),
    conditionImmune: both(own.conditionImmune, form.conditionImmune),
    vulnerable: own.vulnerable,
    traits: lacking(own.traits, form.traits),
    actions: lacking(kept, form.actions),
    bonus: lacking(own.bonus, form.bonus),
    reactions: lacking(own.reactions, form.reactions),
    legendary: own.legendary,
    legendaryUses: own.legendaryUses,
    ...(own.lair ? { lair: own.lair } : {}),
  };
}

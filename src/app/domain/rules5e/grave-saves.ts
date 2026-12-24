import type { Fighter } from '@axe/domain/rules5e/battle';
import { isNoLarger } from '@axe/domain/rules5e/fit-for';
import { effectFor, isKilledOutright } from '@axe/domain/rules5e/harm';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import type { BoonGiven, ConditionName, HitEffect, SaveAsked } from '@axe/domain/rules5e/rules-data';
import { averageOf } from '@axe/domain/rules5e/rules-dice';

/** The conditions that leave one all but out of a fight. */
const CRIPPLING: readonly ConditionName[] = [
  'incapacitated',
  'paralyzed',
  'petrified',
  'stunned',
  'unconscious',
  'restrained',
  'charmed',
];

/** The share of the hit points one has left that is grave to lose at once. */
const GRAVE_SHARE = 0.25;

/** What of a save there is to fail: the first time, by so much or again, turn after turn, and all the while. */
type Failing = Pick<SaveAsked, 'fail' | 'worse' | 'hold' | 'full'>;

/**
 * All an effect does to somebody at once: what it does by the hit points left to that one, with what it does besides to
 * such a creature and to one no larger than that.
 */
function partsFor(target: Fighter, effect: HitEffect | undefined): HitEffect[] {
  if (!effect) return [];
  const here = effectFor(effect, target);
  const { kindsMore, sizedMore } = here;
  return [
    here,
    ...(kindsMore && countsAsOneOf(target.creature, kindsMore.kinds) ? partsFor(target, kindsMore.effect) : []),
    ...(sizedMore && isNoLarger(target, sizedMore.noLarger) ? partsFor(target, sizedMore.effect) : []),
  ];
}

/** Everything failing a save, or several at once, does to somebody or comes to do later. */
export function broughtOn(target: Fighter, asked: readonly Failing[]): HitEffect[] {
  return asked.flatMap(({ fail, worse, hold, full }) =>
    [fail, worse, hold?.fails, full].flatMap((effect) => partsFor(target, effect))
  );
}

/**
 * The conditions some effects bring, but for what a disease or a curse one of them lays brings in its turn.
 */
export function conditionsBrought(effects: readonly (HitEffect | undefined)[]): ConditionName[] {
  const brings = effects.flatMap((effect) => [
    ...(effect?.conditions ?? []).filter((given) => given.while !== 'ailing').map(({ is }) => is),
    ...(effect?.gives?.ails || effect?.gives?.while === 'ailing' ? [] : (effect?.gives?.conditions ?? [])),
  ]);
  return [...new Set(brings)];
}

/**
 * Whether what is laid on somebody takes it out of its own hands, or its magic from one that casts. A command obeyed on
 * one turn and no more does not, though it is one to be talked into leaving, or into fighting no more.
 */
function isMastered({ creature }: Fighter, given: BoonGiven): boolean {
  const { addled, compelled, reels, noSpells, obeys, worded } = given;
  const isTalkedInto = worded === true || obeys === 'leave' || obeys === 'desist';
  const isCasting = creature.actions?.some(({ kind }) => kind === 'spells') === true;
  return !!addled || compelled === true || reels === true || isTalkedInto || (noSpells === true && isCasting);
}

/** Whether an effect makes an end of somebody, or takes it out of the fight, whatever hit points are left to it. */
function isUndoing(effect: HitEffect, target: Fighter): boolean {
  const { gone, away, drops, swallows, possesses, jars, gives } = effect;
  const takesOut = [gone, away, drops, swallows, possesses, jars].some((one) => one !== undefined && one !== false);
  return takesOut || isKilledOutright(effect, target) || (gives !== undefined && isMastered(target, gives));
}

/**
 * Whether failing a save, or several at once, is grave to somebody, as which it is worth what one may do about it: it
 * cripples it, makes an end of it, or deals it a good part of the hit points it has left.
 */
export function isGraveFor(target: Fighter, asked: readonly Failing[]): boolean {
  const effects = broughtOn(target, asked);
  if (conditionsBrought(effects).some((one) => CRIPPLING.includes(one))) return true;
  if (effects.some((effect) => isUndoing(effect, target))) return true;
  const dealt = asked.flatMap(({ fail }) => partsFor(target, fail)).flatMap(({ damage }) => damage ?? []);
  return dealt.reduce((sum, { dice }) => sum + averageOf(dice), 0) >= target.hp * GRAVE_SHARE;
}

import { chanceOfCheck, type CheckAsked, rollCheck } from '@axe/domain/rules5e/ability-checks';
import { type Battle, type Beat, type Fighter, isAble } from '@axe/domain/rules5e/battle';
import { checkBonusOf } from '@axe/domain/rules5e/conditions';
import { giveGoods, goodsLeft } from '@axe/domain/rules5e/gear-held';
import { gearName } from '@axe/domain/rules5e/gear-names';
import { drawnFrom, venomOf } from '@axe/domain/rules5e/poison-vials';
import { poisonThem, venomIn } from '@axe/domain/rules5e/poisons';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * Drawing the poison out of a creature that is dead or can do nothing about it, with a kit for that and time enough: a
 * dose of what comes with its bite or its sting, once out of each. By the older rules, which tell of that with poisons
 * that are sold alone, only those are drawn, by the check of the newer.
 */

/** A creature that lies dead off the board, its poison in it yet or not. */
export interface Carcass extends Pick<Fighter, 'venomDrawn'> {
  readonly id: string;
  readonly creature: Creature;
}

/** What it takes to draw the poison out of a creature. */
const TO_DRAW = { ability: 'int', skill: 'nature' } as const;
const DRAW_DC = 20;
/** By how much one fails that gets the poison on itself. */
const BADLY = 5;
/** The tool it takes. */
const KIT = 'poisoners-kit';

/** The minutes it takes, as dice. */
export const DRAW_MINUTES = '1d6';

/**
 * What goes by the poison of a creature, where it has any of its own to be drawn: what a person uses is none of its
 * own.
 */
function venomFrom({ edition }: Battle, creature: Creature): string | undefined {
  if (creature.type === 'humanoid' || !venomIn(creature)) return undefined;
  const id = venomOf(creature.id);
  return edition === '5.1' && drawnFrom(id) !== undefined ? undefined : id;
}

/** The creatures about that one might draw poison out of: the dead, and those that can do nothing. */
function drawable(battle: Battle, fighter: Fighter): (Fighter | Carcass)[] {
  const lying = battle.fighters.filter((one) => !one.gone && !one.dust && (one.dead || !isAble(one)));
  const all: (Fighter | Carcass)[] = [...lying, ...(battle.carcasses ?? [])];
  return all.filter(({ venomDrawn = [] }) => venomDrawn !== true && !venomDrawn.includes(fighter.id));
}

/** The poisons a fighter may try to draw a dose of now, with a kit for that and nobody to fight. */
export function venomsToDraw(battle: Battle, fighter: Fighter): string[] {
  if (!battle.leisure || goodsLeft(battle, KIT) < 1) return [];
  return [...new Set(drawable(battle, fighter).flatMap(({ creature }) => venomFrom(battle, creature) ?? []))];
}

/**
 * The check somebody makes to draw poison: one of Nature with the kit for that, which one practised with the kit adds
 * that to where it is not in the skill, and has advantage on by the newer rules where it is in both.
 */
function checkFor({ edition }: Battle, who: Fighter): CheckAsked {
  const { tools, skills } = who.creature;
  const kit = tools?.[KIT];
  if (kit === undefined) return { ...TO_DRAW, tool: KIT };
  if (skills?.nature !== undefined) return { ...TO_DRAW, tool: KIT, ...(edition === '5.1' ? {} : { better: 1 }) };
  return { ...TO_DRAW, tool: KIT, plus: checkBonusOf(who, 'int') + kit, isTrained: true };
}

/** What it takes for somebody to draw poison, and how likely that is to come off. */
export function drawOdds(battle: Battle, who: Fighter): { check: typeof TO_DRAW & { dc: number }; chance: number } {
  return { check: { ...TO_DRAW, dc: DRAW_DC }, chance: chanceOfCheck(battle, who, checkFor(battle, who), DRAW_DC) };
}

/**
 * Has somebody try to draw a dose of a poison out of one of the creatures there that has it: the party has that where
 * it comes off, and there is no more to be had of that creature; where it does not, whoever tried gets none out of it
 * any more, and gets it on itself where that goes badly.
 */
export function drawVenom(battle: Battle, who: Fighter, id: string, draw: Draw): Beat[] {
  const from = drawable(battle, who).find(({ creature }) => venomFrom(battle, creature) === id);
  if (!from) return [];
  const name = gearName(id, 'draw');
  const roll = rollCheck(battle, who, { ...checkFor(battle, who), dc: DRAW_DC, name }, draw);
  const made = roll.total >= DRAW_DC;
  const { venomDrawn } = from;
  from.venomDrawn = made || [...(venomDrawn === true ? [] : (venomDrawn ?? [])), who.id];
  if (made) giveGoods(battle, id);
  const tried: Beat = { is: 'save', who: who.id, name, ability: 'int', dc: DRAW_DC, roll, made, check: true };
  return DRAW_DC - roll.total >= BADLY ? [tried, ...poisonThem(battle, who, [who], id, draw)] : [tried];
}

import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { hasCondition, scoreOf } from '@axe/domain/rules5e/conditions';
import { countOf } from '@axe/domain/rules5e/gear-goods';
import { bearWorn, bring } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import type { TimeSpan } from '@axe/domain/rules5e/item-charges';
import { restLong } from '@axe/domain/rules5e/resting';
import { type CreatureSize, modifierOf, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';

/**
 * What a party eats and drinks from day to day, and what comes of it where it has not enough. It is counted where the
 * battle has a larder (see `Battle.larder`), and nobody goes hungry anywhere else.
 */

/** The dry food of one day for somebody of the size of a human, and what water is carried in, as the books sell them. */
const RATIONS = 'rations';
const WATERSKIN = 'waterskin';
/** What an animal eats in a day, however large it is, as the books sell it. */
const FEED = 'feed';
/** What going without food goes by, and going without water. */
export const HUNGER: HouseName = 'hunger';
export const THIRST: HouseName = 'thirst';

/** The seconds there are in a day, and in a round of a fight. */
const DAY_S = 24 * 3600;
const ROUND_S = 6;

export const PINTS_A_GALLON = 8;
/** How much water one skin holds. */
export const PINTS_A_SKIN = 4;
/** Less than this of something is nothing, as what is shared out does not always come out even. */
const NAUGHT = 1e-6;

/** What the party has to eat and to drink besides whole rations, which are among its goods. */
export interface Larder {
  /** What is left of a ration somebody has eaten of. */
  readonly opened: number;
  /** The water in its skins, in pints; they are full where nothing is said. */
  readonly water?: number;
  /** Food made by magic, for how many days of one person, and how many rounds it keeps yet. */
  readonly fresh?: { readonly food: number; readonly left: number };
}

/** How much of what it needs somebody has the party give it, where not all of it. */
export const SHORT_RATIONS = ['half', 'none'] as const;
export type ShortRation = (typeof SHORT_RATIONS)[number];

/** What somebody has had of late. */
export interface Fare {
  /** How much of the food and of the water it needs in a day it has had today, 1 being all of it. */
  readonly ate: number;
  readonly drank: number;
  /** How many days it has gone without food, by halves of them by the older rules. */
  readonly hungry?: number;
  /** Whether it has had something of both since its last long rest. */
  readonly fed?: true;
  /** What it is content with of the food, where that is not all it needs. */
  readonly takes?: ShortRation;
}

const NOTHING_YET: Fare = { ate: 0, drank: 0 };
const TAKES: Readonly<Record<ShortRation, number>> = { half: 0.5, none: 0 };

/** What somebody has had of late, nothing yet for one of whom nothing is written down. */
export function fareOf({ fare }: Fighter): Fare {
  return fare ?? NOTHING_YET;
}

/** How much food one of each size needs in a day by the newer rules, in rations; the older ones tell of no sizes. */
const EATS: Readonly<Record<CreatureSize, number>> = {
  tiny: 0.25,
  small: 1,
  medium: 1,
  large: 4,
  huge: 16,
  gargantuan: 64,
};

/**
 * What somebody needs in a day: food in rations and water in pints, twice as much of that where it is hot by the older
 * rules. One that needs neither has none, as has one of stone, one dead, and whatever a spell has called up.
 */
export function needsOf(
  { edition, clime }: Pick<Battle, 'edition' | 'clime'>,
  fighter: Fighter
): { readonly food: number; readonly water: number } {
  if (!isFed(fighter)) return { food: 0, water: 0 };
  if (edition === '5.1') return { food: 1, water: PINTS_A_GALLON * (clime?.heat ? 2 : 1) };
  const size = EATS[fighter.creature.size];
  return { food: size, water: size * PINTS_A_GALLON };
}

/** Whether it is seen to what somebody eats and drinks: one of the party, alive, and of flesh and blood. */
function isFed(fighter: Fighter): boolean {
  const { side, dead, calledBy, called, creature } = fighter;
  if (side !== 'party' || dead || calledBy !== undefined || called !== undefined) return false;
  if (creature.type === 'undead' || creature.type === 'construct' || creature.type === 'elemental') return false;
  return !hasCondition(fighter, 'petrified') && !creature.traits?.some(({ sustained }) => sustained);
}

/** Everybody whose food and water are seen to, in a fight or out of it. */
function eatersOf({ fighters, about = [] }: Battle): Fighter[] {
  return [...fighters, ...about].filter(isFed);
}

/** The food the party has, in rations: what magic made of it, and what it carries. */
export function foodIn({ goods, larder }: Pick<Battle, 'goods' | 'larder'>): number {
  return (larder?.fresh?.food ?? 0) + (larder?.opened ?? 0) + countOf(goods, RATIONS);
}

/** How much water the skins of a party hold when they are full, in pints. */
export function skinsHold(goods: Battle['goods']): number {
  return countOf(goods, WATERSKIN) * PINTS_A_SKIN;
}

/** The larder of a party that has just set out: nothing opened, and its skins full. */
export const FRESH_LARDER: Larder = { opened: 0 };

/** The water there is in the skins of the party, in pints. */
export function waterIn({ goods, larder }: Pick<Battle, 'goods' | 'larder'>): number {
  return Math.min(larder?.water ?? Infinity, skinsHold(goods));
}

/**
 * Whether the party has all the water it likes where it is: anywhere that is not said to be dry, and beside water that
 * stands or runs there where it is.
 */
export function hasWaterBy({ clime, fighters, about = [], ground }: Battle): boolean {
  if (!clime?.dry) return true;
  const { grid, waters } = ground;
  if (!waters) return false;
  const party = [...fighters, ...about].filter(({ side, dead, gone }) => side === 'party' && !dead && !gone);
  return party.some((one) =>
    [...waters.keys()].some((cell) => feetBetween(grid, one, { at: cell, span: 1 }) <= FEET_A_CELL)
  );
}

/** Has the party fill its skins, where there is water to fill them with. */
export function fillSkins(battle: Battle): void {
  const { larder, goods } = battle;
  if (!larder || !hasWaterBy(battle)) return;
  battle.larder = { ...larder, water: skinsHold(goods) };
}

/** Takes so many rations out of what the party has to eat, what magic made of it before the rest. */
function takeFood(battle: Battle, much: number): void {
  const { larder, goods = {} } = battle;
  if (!larder || much < NAUGHT) return;
  const { fresh, ...rest } = larder;
  const ofFresh = Math.min(fresh?.food ?? 0, much);
  const kept = fresh && fresh.food - ofFresh > NAUGHT ? { fresh: { ...fresh, food: fresh.food - ofFresh } } : {};
  const { [RATIONS]: _, ...others } = goods;
  const left = rest.opened + countOf(goods, RATIONS) - (much - ofFresh) + NAUGHT;
  const whole = Math.max(0, Math.floor(left));
  const opened = Math.max(0, left - whole);
  battle.larder = { ...rest, ...kept, opened: opened < 2 * NAUGHT ? 0 : round(opened) };
  battle.goods = whole > 0 ? { ...others, [RATIONS]: whole } : others;
}

/** So much with what adding and taking away in fractions leaves of it taken off. */
function round(much: number): number {
  return Math.round(much * 1e4) / 1e4;
}

/**
 * Has the party eat and drink what each of it has not had yet of what it is to have today, as long as there is any: too
 * little of it is shared out alike. The water they drink is what they carry where there is none about.
 */
export function haveMeal(battle: Battle): Beat[] {
  if (!battle.larder) return [];
  const eaters = eatersOf(battle);
  for (const one of eaters) giveFeed(battle, one);
  const inSkins = waterIn(battle);
  const wants = eaters.map((one) => {
    const { ate, drank, takes } = fareOf(one);
    const needs = needsOf(battle, one);
    return {
      one,
      food: needs.food * Math.max(0, (takes ? TAKES[takes] : 1) - ate),
      water: needs.water * Math.max(0, 1 - drank),
      needs,
    };
  });
  const food = wants.reduce((sum, each) => sum + each.food, 0);
  const water = wants.reduce((sum, each) => sum + each.water, 0);
  if (food < NAUGHT && water < NAUGHT) return [];
  const isByWater = hasWaterBy(battle);
  const eats = food < NAUGHT ? 0 : Math.min(1, foodIn(battle) / food);
  const drinks = water < NAUGHT ? 0 : isByWater ? 1 : Math.min(1, inSkins / water);
  for (const each of wants) {
    if (each.needs.food <= 0) continue;
    has(battle, each.one, (each.food * eats) / each.needs.food, (each.water * drinks) / each.needs.water);
  }
  takeFood(battle, food * eats);
  battle.larder = { ...battle.larder, water: round(Math.max(0, inSkins - (isByWater ? 0 : water * drinks))) };
  fillSkins(battle);
  return [
    {
      is: 'meal',
      who: eaters[0].id,
      food: round(food * eats),
      water: Math.round(water * drinks),
      leftFood: round(foodIn(battle)),
      leftWater: Math.floor(waterIn(battle)),
      ...(isByWater ? { byWater: true as const } : {}),
      ...((food >= NAUGHT && eats < 1) || (water >= NAUGHT && drinks < 1) ? { short: true as const } : {}),
    },
  ];
}

/** Has an animal that has yet to eat today have the feed of a day, where the party has any with it. */
function giveFeed(battle: Battle, fighter: Fighter): void {
  const { goods = {} } = battle;
  const { ate, takes } = fareOf(fighter);
  if (fighter.creature.type !== 'beast' || takes || ate > 0 || countOf(goods, FEED) < 1) return;
  const { [FEED]: feed, ...others } = goods;
  battle.goods = feed > 1 ? { ...others, [FEED]: feed - 1 } : others;
  has(battle, fighter, 1, 0);
}

/** Has somebody have had so much more of what it needs in a day, which is what what it owes to hunger and thirst waits for. */
function has(battle: Battle, fighter: Fighter, food: number, water: number): void {
  const was = fareOf(fighter);
  const ate = Math.min(1, round(was.ate + food));
  const drank = Math.min(1, round(was.drank + water));
  const isFedNow = was.fed || (ate > 0 && drank > 0);
  fighter.fare = { ...was, ate, drank, ...(isFedNow ? { fed: true as const } : {}) };
  const isOver = ({ owed }: EffectOn): boolean =>
    battle.edition === '5.1' ? ate >= 1 && drank >= 1 : owed === 'food' ? ate >= 1 : drank >= 1;
  for (const one of [...fighter.effects, ...(fighter.suspended ?? [])]) if (one.owed && isOver(one)) delete one.owed;
}

/** How much food and water are enough for no harm to come of a day by the newer rules, and to be half of one by the older. */
const HALF = 0.5;
/** What the saves of those with too little water by the older rules, and too little food by the newer, are made against. */
const THIRST_DC = 15;
const HUNGER_DC = 10;
/** After how many days without any food the newer rules have one exhausted by that alone. */
const DAYS_WITHOUT = 5;

/**
 * Has a day be over for those whose food and water are seen to: they have what they are to have of it first, and then
 * whatever comes of having had too little does (see {@link parch} and {@link starve}).
 */
export function closeDay(battle: Battle, draw: Draw): Beat[] {
  if (!battle.larder) return [];
  const beats = haveMeal(battle);
  for (const one of eatersOf(battle)) {
    const { ate, drank, hungry = 0, ...others } = fareOf(one);
    const days = daysWithout(battle.edition, hungry, ate);
    if (isTiredByIt(one)) {
      beats.push(...parch(battle, one, drank, draw), ...starve(battle, one, ate, days, draw));
      beats.push(...bearWorn(battle, one, draw));
    }
    one.fare = { ...others, ate: 0, drank: 0, ...(days > 0 ? { hungry: days } : {}) };
  }
  return beats;
}

/** How many days somebody has gone without food once another is over, on which it ate so much of what it needs. */
function daysWithout(edition: RulesEdition, before: number, ate: number): number {
  if (edition === '5.2.1') return ate > 0 ? 0 : before + 1;
  if (ate >= 1) return 0;
  return before + (ate >= HALF ? HALF : 1);
}

/** Whether going without food and drink exhausts somebody (see `CreatureTrait.fasts`). */
function isTiredByIt({ creature }: Fighter): boolean {
  return !creature.traits?.some(({ fasts }) => fasts);
}

/**
 * What comes of too little water at the end of a day. By the older rules one that had half of what it needs saves
 * against a level of exhaustion and one with less has it without, or two where it has one already; by the newer one
 * with less than half has a level, and nothing comes of more.
 */
function parch(battle: Battle, fighter: Fighter, drank: number, draw: Draw): Beat[] {
  if (drank >= 1) return [];
  if (battle.edition === '5.2.1') return drank < HALF ? tire(battle, fighter, 'water', 1) : [];
  const levels = exhaustionOf(fighter) > 0 ? 2 : 1;
  if (drank < HALF) return tire(battle, fighter, 'water', levels);
  const saved = rollSave(
    battle,
    fighter,
    'con',
    THIRST_DC,
    { name: THIRST, by: undefined, brings: ['exhaustion'] },
    draw
  );
  return [saved.beat, ...(saved.made ? [] : tire(battle, fighter, 'water', levels))];
}

/**
 * What comes of too little food at the end of a day, so many of which it has gone without by then. By the older rules
 * one goes without for three days and as many more as its constitution gives it, one at the least, and has a level of
 * exhaustion each day past that; by the newer one that had less than half of what it needs saves against one each day,
 * and has one without that after five days of nothing.
 */
function starve(battle: Battle, fighter: Fighter, ate: number, days: number, draw: Draw): Beat[] {
  if (battle.edition === '5.1') {
    const most = Math.max(1, 3 + modifierOf(scoreOf(fighter, 'con')));
    return days > most && ate < 1 ? tire(battle, fighter, 'food', 1) : [];
  }
  if (ate >= HALF) return [];
  if (ate <= 0) return days >= DAYS_WITHOUT ? tire(battle, fighter, 'food', 1) : [];
  const saved = rollSave(
    battle,
    fighter,
    'con',
    HUNGER_DC,
    { name: HUNGER, by: undefined, brings: ['exhaustion'] },
    draw
  );
  return [saved.beat, ...(saved.made ? [] : tire(battle, fighter, 'food', 1))];
}

function tire(battle: Battle, fighter: Fighter, owed: 'food' | 'water', levels: number): Beat[] {
  const from = { name: owed === 'food' ? HUNGER : THIRST, by: fighter.id };
  return Array.from({ length: levels }).flatMap(() => bring(battle, fighter, { is: 'exhaustion', owed }, from));
}

/**
 * Whether a long rest takes a level of exhaustion off somebody: by the older rules only off one that has had something
 * to eat and to drink since the last, where that is seen to.
 */
export function isEasedByRest(
  { edition, larder, clime }: Pick<Battle, 'edition' | 'larder' | 'clime'>,
  one: Fighter
): boolean {
  if (edition !== '5.1' || !larder || needsOf({ edition, clime }, one).food <= 0) return true;
  return fareOf(one).fed === true;
}

/**
 * Has somebody have a long rest (see `restLong`), which takes no exhaustion off it where that waits for something to
 * eat and to drink (see {@link isEasedByRest}); from then on it is counted anew what it has had since.
 */
export function restFed(battle: Battle, fighter: Fighter): boolean {
  const hasRested = restLong(fighter, battle.edition, { eases: isEasedByRest(battle, fighter) });
  if (hasRested && fighter.fare?.fed) {
    const { fed: _, ...fare } = fighter.fare;
    fighter.fare = fare;
  }
  return hasRested;
}

/** Has somebody have eaten enough for a day by one thing, as a berry a spell has in somebody's hand is. */
export function sustain(battle: Battle, fighter: Fighter): void {
  if (battle.larder && isFed(fighter)) has(battle, fighter, 1, 0);
}

/** Has somebody have had all it needs of both today, as at a feast. */
export function feast(battle: Battle, fighters: readonly Fighter[]): void {
  if (battle.larder) for (const one of fighters) if (isFed(one)) has(battle, one, 1, 1);
}

/**
 * Has the food and the water a spell makes be there: as many pounds of food, which keeps for so many rounds, and as many
 * pints of water, which goes into the skins once nobody is thirsty.
 */
export function makeFare(
  battle: Battle,
  { food, pints, rounds }: { readonly food: number; readonly pints: number; readonly rounds: number }
): void {
  if (!battle.larder) return;
  battle.larder = { ...battle.larder, fresh: { food, left: rounds } };
  drinkOf(battle, pints);
}

/** Has everybody drink of water there is so much of, and what is left of it go into the skins as far as they hold it. */
export function drinkOf(battle: Battle, pints: number): void {
  if (!battle.larder) return;
  let left = pints;
  for (const one of eatersOf(battle)) {
    const needs = needsOf(battle, one).water;
    const drinks = Math.min(left, needs * Math.max(0, 1 - fareOf(one).drank));
    if (drinks <= 0) continue;
    left -= drinks;
    has(battle, one, 0, drinks / needs);
  }
  battle.larder = { ...battle.larder, water: Math.min(skinsHold(battle.goods), waterIn(battle) + left) };
}

/**
 * What some time does to what those of a party have had to eat and to drink: each midnight in it is the end of a day
 * (see {@link closeDay}), and what a spell made to eat is bad in time.
 */
export function dineMeanwhile(battle: Battle, { from, to }: TimeSpan, draw: Draw): Beat[] {
  if (!battle.larder) return [];
  const beats: Beat[] = [];
  let at = from;
  for (let midnight = (Math.floor(from / DAY_S) + 1) * DAY_S; midnight <= to; midnight += DAY_S) {
    spoilFare(battle, (midnight - at) / ROUND_S);
    beats.push(...closeDay(battle, draw));
    at = midnight;
  }
  spoilFare(battle, (to - at) / ROUND_S);
  return beats;
}

/** Has nothing somebody is exhausted by wait for food or water any more, as where nobody counts those. */
export function oweNothing(fighter: Fighter): void {
  for (const one of [...fighter.effects, ...(fighter.suspended ?? [])]) delete one.owed;
}

/** Has so many rounds go by for the food a spell made, which is bad after that. */
function spoilFare(battle: Battle, rounds: number): void {
  const { larder } = battle;
  if (!larder?.fresh) return;
  const { fresh, ...rest } = larder;
  const left = fresh.left - rounds;
  battle.larder = left > 0 ? { ...rest, fresh: { ...fresh, left } } : rest;
}

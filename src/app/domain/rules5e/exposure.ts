import { type Battle, type Beat, type Fighter, hasBoon, homeOf } from '@axe/domain/rules5e/battle';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import { rollSave, type SaveAgainst } from '@axe/domain/rules5e/battle-rolls';
import { scoreOf, swimOf } from '@axe/domain/rules5e/conditions';
import { hasWaterBy, waterIn } from '@axe/domain/rules5e/fare';
import { WEIGHT_OF } from '@axe/domain/rules5e/gear-armour';
import { goodsLeft } from '@axe/domain/rules5e/gear-held';
import { bearWorn, bring, takesAs } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { depthOfWater, isInWater } from '@axe/domain/rules5e/immersion';
import { ROUNDS_A_MINUTE, ROUNDS_AN_HOUR } from '@axe/domain/rules5e/rounds';
import type { DamageKind } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * What a place does to those who are in it just by being what it is, by the newer rules: cold that freezes, heat that
 * bakes, water as cold as ice, and water a hundred feet deep and more. The older rules have nothing of the kind but the
 * more to drink where it is hot (see `needsOf`).
 */

/** How many rounds somebody has borne something of a place since it was last tried by that, or since that began. */
export interface Exposure {
  readonly cold?: number;
  readonly heat?: number;
  /** How many hours of the heat it has borne already, by which each is the harder to bear. */
  readonly hot?: number;
  /** How many rounds it has been in water as cold as ice, and swum in deep water. */
  readonly frigid?: number;
  readonly deep?: number;
}

/** What each of them goes by. */
export const BITTER_COLD: HouseName = 'bitter-cold';
export const BLAZING_HEAT: HouseName = 'blazing-heat';
export const FRIGID_WATER: HouseName = 'frigid-water';
export const DEEP_WATER: HouseName = 'deep-water';

const COLD_DC = 10;
const HEAT_DC = 5;
const WATER_DC = 10;
/** How deep water is that weighs on whoever swims in it, in feet. */
const DEEP = 100;

/** What there is to wrap oneself in, and what to sleep in, against the cold. */
const BLANKET = 'blanket';
const BEDROLL = 'bedroll';

/** Whether it freezes where a fight is: where it is as cold as that, where it snows, and where water has turned to ice. */
export function isFreezing({ clime, ground: { weather, ices } }: Pick<Battle, 'clime' | 'ground'>): boolean {
  return clime?.cold === true || weather?.falls === 'snow' || (ices?.size ?? 0) > 0;
}

/** How a party is away from where it is on the board: lodged under a roof somewhere, or abroad in the country about. */
export type Away = 'lodged' | 'abroad';

/** How the time a place is borne for is spent. */
export interface Bearing {
  readonly isFighting: boolean;
  readonly isResting?: boolean;
  /** Whether the party is away from where it is on the board all the while. */
  readonly away?: Away;
}

/**
 * Has somebody of the party bear what a place does to it for so many rounds, each hour of cold, heat or deep water and
 * each minute of water as cold as ice that is over tried by a save against a level of exhaustion. What it is out of
 * again is forgotten. Those who are at home there bear it, as whoever is met in a place is.
 */
export function bearPlace(
  battle: Battle,
  fighter: Fighter,
  rounds: number,
  draw: Draw,
  { isFighting, isResting = false, away }: Bearing
): Beat[] {
  if (battle.edition !== '5.2.1' || away === 'lodged' || homeOf(fighter) !== 'party' || fighter.dead || fighter.gone) {
    fighter.bears = undefined;
    return [];
  }
  const { clime } = battle;
  const isWet = !isResting && !away && isInWater(battle, fighter);
  const bore = fighter.bears ?? {};
  const beats: Beat[] = [];
  const bears: { -readonly [K in keyof Exposure]: Exposure[K] } = {};
  const tryBy = (dc: number, against: SaveAgainst): void => {
    if (!fighter.dead) beats.push(...tire(battle, fighter, dc, against, draw));
  };
  if (clime?.cold && !isHardened(fighter, 'cold')) {
    let spent = (bore.cold ?? 0) + rounds;
    for (; spent >= ROUNDS_AN_HOUR; spent -= ROUNDS_AN_HOUR)
      if (!(isResting && hasOne(battle, fighter, BEDROLL)))
        tryBy(COLD_DC, { ...ofPlace(BITTER_COLD), eased: !isFighting && hasOne(battle, fighter, BLANKET) });
    bears.cold = spent;
  }
  if (clime?.heat && !isHardened(fighter, 'fire') && !hasWater(battle)) {
    let spent = (bore.heat ?? 0) + rounds;
    let hot = bore.hot ?? 0;
    for (; spent >= ROUNDS_AN_HOUR; spent -= ROUNDS_AN_HOUR, hot++)
      tryBy(HEAT_DC + hot, { ...ofPlace(BLAZING_HEAT), hindered: isClad(fighter) });
    Object.assign(bears, { heat: spent, hot });
  }
  if (isWet && (clime?.cold || isIcy(battle, fighter)) && !isHardened(fighter, 'cold')) {
    const free = scoreOf(fighter, 'con') * ROUNDS_A_MINUTE;
    const before = bore.frigid ?? 0;
    const now = before + rounds;
    const past = (spent: number): number => Math.max(0, Math.floor((spent - free) / ROUNDS_A_MINUTE));
    for (let nth = past(before); nth < past(now); nth++) tryBy(WATER_DC, ofPlace(FRIGID_WATER));
    bears.frigid = now;
  }
  if (isWet && swimOf(fighter) <= 0 && deepestAt(battle, fighter) > DEEP) {
    let spent = (bore.deep ?? 0) + rounds;
    for (; spent >= ROUNDS_AN_HOUR; spent -= ROUNDS_AN_HOUR) tryBy(WATER_DC, ofPlace(DEEP_WATER));
    bears.deep = spent;
  }
  fighter.bears = Object.values(bears).some((spent) => spent) ? bears : undefined;
  return beats.length > 0 ? [...beats, ...bearWorn(battle, fighter, draw)] : beats;
}

function ofPlace(name: HouseName): SaveAgainst {
  return { name, by: undefined, brings: ['exhaustion'] };
}

/** Has somebody save against a level of exhaustion that comes of where it is, or of how it goes about. */
export function tire(battle: Battle, fighter: Fighter, dc: number, against: SaveAgainst, draw: Draw): Beat[] {
  const saved = rollSave(battle, fighter, 'con', dc, against, draw);
  const from = { name: against.name, by: fighter.id };
  return [saved.beat, ...(saved.made ? [] : bring(battle, fighter, { is: 'exhaustion' }, from))];
}

/** Whether cold or heat is nothing to somebody, as it takes little or no harm of it at any time. */
function isHardened(fighter: Fighter, type: DamageKind): boolean {
  if (type === 'cold' && hasBoon(fighter, 'warmed')) return true;
  const share = takesAs(fighter, type, true);
  return share === 0 || share === 0.5;
}

/** Whether there is anything to drink for the party, about it or in its skins; there is where nobody counts it. */
function hasWater(battle: Battle): boolean {
  return !battle.larder || hasWaterBy(battle) || waterIn(battle) > 0;
}

/** Whether there are as many of something among the goods of the party as it takes for somebody to have one, in turn. */
function hasOne(battle: Battle, fighter: Fighter, id: string): boolean {
  const party = battle.fighters.filter((one) => homeOf(one) === 'party' && !one.called && !one.dead);
  const nth = party.indexOf(fighter);
  return nth >= 0 && nth < goodsLeft(battle, id);
}

/** Whether somebody wears armour that is no light one. */
function isClad({ creature }: Fighter): boolean {
  const { wears } = creature;
  return wears !== undefined && WEIGHT_OF[wears] !== 'light';
}

/** Whether somebody is in water with ice on it, or beside that. */
function isIcy({ ground }: Battle, fighter: Fighter): boolean {
  return footprintOf(ground.grid, fighter).some((cell) => ground.icy?.has(cell) === true);
}

function deepestAt({ ground }: Battle, fighter: Fighter): number {
  return Math.max(...footprintOf(ground.grid, fighter).map((cell) => depthOfWater(ground, cell)));
}

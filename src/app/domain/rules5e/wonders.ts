import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { endCured } from '@axe/domain/rules5e/curing';
import { haunt } from '@axe/domain/rules5e/demon-possession';
import { grant, heal, hurt, tellOf } from '@axe/domain/rules5e/harm';
import { type HouseName, OMEN_NAMES, type OmenName } from '@axe/domain/rules5e/house-names';
import { throwFor } from '@axe/domain/rules5e/inspired-dice';
import { HEALING_POTIONS, magicItemOf, potionOf } from '@axe/domain/rules5e/magic-items';
import type { BoonGiven } from '@axe/domain/rules5e/rules-data';
import { type Draw } from '@axe/domain/rules5e/rules-dice';
import { expose } from '@axe/domain/rules5e/sicknesses';

/** What drinking of a holy spring goes by, and praying at an old shrine. */
const SPRING: HouseName = 'holy-spring';
const SHRINE: HouseName = 'old-shrine';

/** What an omen of a shrine does to whoever prayed at it. */
interface Omen {
  readonly isIll?: true;
  readonly boon?: BoonGiven;
  /** Whether it closes every wound. */
  readonly mends?: true;
  /** What share of all the hit points somebody may have it takes. */
  readonly takes?: number;
}

const OMENS: Readonly<Record<OmenName, Omen>> = {
  'omen-might': { boon: { rolls: '+1d4' } },
  'omen-ward': { boon: { ac: 2 } },
  'omen-stride': { boon: { speedTimes: 2 } },
  'omen-mend': { mends: true },
  'omen-doubt': { isIll: true, boon: { rolls: '-1d4' } },
  'omen-frailty': { isIll: true, boon: { ac: -2 } },
  'omen-weariness': { isIll: true, boon: { speedTimes: 0.5 } },
  'omen-toll': { isIll: true, takes: 0.25 },
};

/** How often a shrine answers a prayer with something ill. */
const ILL_CHANCE = 1 / 3;

/** How long an omen lasts, in turns: longer than any fight, at the end of which it is over. */
const OMEN_TURNS = 600;

/** How many floors down the water of a spring is as strong as the next potion. */
const FLOORS_A_POTION = 4;

/** Whether the water of a spring would do somebody any good. */
export function isInNeedOfWater(who: Fighter): boolean {
  return !who.dead && !who.gone && (who.hp < who.maxHp || hasCondition(who, 'poisoned'));
}

/**
 * Has those about a spring drink of it, at the hand of one of them: it gives each of them back what a healing
 * potion found so deep down does, thrown once for them all, and takes poison off them. Water that is `foul` may rot
 * their eyes besides (see `expose`).
 */
export function drinkOfSpring(
  battle: Battle,
  who: Fighter,
  drinkers: readonly Fighter[],
  floor: number,
  draw: Draw,
  { foul = false }: { readonly foul?: boolean } = {}
): Beat[] {
  const nth = Math.min(HEALING_POTIONS.length, Math.ceil(Math.max(1, floor) / FLOORS_A_POTION)) - 1;
  const drunk = potionOf(magicItemOf(HEALING_POTIONS[nth])!);
  const beats: Beat[] = [];
  const dice = (drunk.kind === 'heal' && drunk.dice) || '1';
  const thrown = throwFor(battle, who, dice, SPRING, draw, tellOf(beats));
  const isPoison = ({ condition }: EffectOn): boolean => condition === 'poisoned';
  return [
    { is: 'use', who: who.id, name: SPRING, as: 'action', targets: drinkers.map(({ id }) => id) },
    ...beats,
    ...drinkers.flatMap((one) => [
      ...endCured(battle, one, one.effects.filter(isPoison), draw),
      ...(one.hp < one.maxHp ? heal(battle, one, thrown.total, SPRING, who.id, thrown) : []),
      ...(foul ? expose(battle, one, 'sight-rot', undefined, draw) : []),
    ]),
  ];
}

/** Somebody praying at a shrine, whatever comes of that. */
export function touchShrine(who: Fighter): Beat[] {
  return [{ is: 'use', who: who.id, name: SHRINE, as: 'action', targets: [who.id] }];
}

/**
 * Has somebody pray at a shrine, which answers with a blessing or, less often, with a curse. `pick` is what it is
 * chosen by, so that the same shrine answers the same prayer alike; none is chosen that would do nothing to them,
 * nor one that would be the end of them. At a place that is `haunted` one without a body answers ill, where one of
 * those does by the rules (see `haunt`).
 */
export function prayAtShrine(
  battle: Battle,
  who: Fighter,
  pick: () => number,
  draw: Draw,
  { haunted = false }: { readonly haunted?: boolean } = {}
): Beat[] {
  const isIll = pick() < ILL_CHANCE;
  const demon = isIll && haunted ? haunt(battle, who, draw) : [];
  if (demon.length > 0) return [...touchShrine(who), ...demon];
  const may = OMEN_NAMES.filter((name) => Boolean(OMENS[name].isIll) === isIll && isFelt(OMENS[name], who));
  const name = may[Math.floor(pick() * may.length)];
  const { boon, mends, takes } = OMENS[name];
  return [
    ...touchShrine(who),
    ...(boon ? grant(battle, who, boon, { name, by: isIll ? '' : who.id, turns: OMEN_TURNS }, draw) : []),
    ...(mends ? heal(battle, who, who.maxHp - who.hp, name, who.id) : []),
    ...(takes ? hurt(battle, who, [{ type: 'necrotic', amount: tollOf(takes, who) }], { name }, draw) : []),
  ];
}

/** Whether an omen would do anything to somebody, and not be the end of them. */
function isFelt({ mends, takes }: Omen, who: Fighter): boolean {
  if (mends) return who.hp < who.maxHp;
  return !takes || who.hp > tollOf(takes, who);
}

function tollOf(share: number, { maxHp }: Fighter): number {
  return Math.max(1, Math.floor(maxHp * share));
}

/** What an omen of a name lays on somebody while it lasts, or null for one that lays nothing, or for no omen. */
export function boonOfOmen(name: string): BoonGiven | null {
  return isOmen(name) ? (OMENS[name].boon ?? null) : null;
}

/** Whether something goes by the name of an omen that is ill. */
export function isIllOmen(name: string): boolean {
  return isOmen(name) && OMENS[name].isIll === true;
}

/** Whether something goes by the name of an omen. */
export function isOmen(name: string): name is OmenName {
  return (OMEN_NAMES as readonly string[]).includes(name);
}

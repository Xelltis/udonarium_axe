import { chanceOfCheck, rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, flies } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing, pitOf } from '@axe/domain/rules5e/battle-ground';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { firstLeft, goodsLeft, hasGoodsAtHand } from '@axe/domain/rules5e/gear-held';
import { isTagged, ROPE_OF_ITS_OWN, ROPED } from '@axe/domain/rules5e/gear-kit';
import { gearName } from '@axe/domain/rules5e/gear-names';
import { grant } from '@axe/domain/rules5e/harm';
import type { Anchor } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { depthOf, pitUnder, type Snare } from '@axe/domain/rules5e/snares';

/**
 * What a party has to climb by: a kit somebody goes up smooth walls with, and anchors itself by so as to fall no
 * farther than that lets it; the rope or the ladder let down into a pit; and the hook thrown up out of one with a rope
 * to it.
 */

/** How far from where it anchored itself somebody goes, and falls, in feet. */
const TETHER_FEET = 25;

/** How high up a hook is thrown to catch on something there, in feet. */
const HOOK_FEET = 50;

/** How deep a pit is that a ladder reaches down into, in feet. */
const LADDER_FEET = 10;

/** What it takes for a hook to catch. */
const TO_CATCH = { ability: 'dex', skill: 'acrobatics', dc: 13 } as const;

/** Where somebody anchored itself by its kit, where it did. */
function anchorOf(one: Fighter | Footing): Anchor | undefined {
  return 'creature' in one ? boonsOf(one).find(({ anchored }) => anchored)?.anchored : undefined;
}

/**
 * The lowest somebody gets by where it anchored itself, in feet from the ground; as low as there is where it did not.
 */
export function lowestOf(one: Fighter | Footing): number {
  const { up } = anchorOf(one) ?? {};
  return up === undefined ? -Infinity : up - TETHER_FEET;
}

/** The highest somebody gets by where it anchored itself; as high as there is where it did not. */
export function highestOf(fighter: Fighter): number {
  const { up } = anchorOf(fighter) ?? {};
  return up === undefined ? Infinity : up + TETHER_FEET;
}

/** Whether a cell is farther from where a fighter anchored itself than that lets it go. */
export function offTether({ ground: { grid } }: Battle, fighter: Fighter): (to: number) => boolean {
  const anchor = anchorOf(fighter);
  if (!anchor) return () => false;
  const post = { at: anchor.at, span: 1 };
  return (to) => feetBetween(grid, { at: to, span: fighter.span }, post) > TETHER_FEET;
}

/**
 * Whether a fighter has a kit to go up walls with that are too smooth to hold on to, one it is anchored by or another.
 */
export function hasClimbingKit(battle: Battle, fighter: Fighter): boolean {
  if (isAnchored(fighter)) return true;
  return hasGoodsAtHand(battle, fighter) && goodsLeft(battle, 'climbers-kit') > 0;
}

/** Whether a fighter may anchor itself where it is: on foot or on a wall, with a kit left to do it by. */
export function mayAnchor(battle: Battle, fighter: Fighter): boolean {
  const isAloft = flies(fighter) || ((fighter.up ?? 0) > 0 && !fighter.overhead);
  return !isAloft && !isAnchored(fighter) && goodsLeft(battle, 'climbers-kit') > 0;
}

/** Has a fighter anchor itself where it is (see {@link mayAnchor}), till it undoes that. */
export function anchor(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  if (!mayAnchor(battle, fighter)) return [];
  const anchored = { at: fighter.at, up: fighter.up ?? 0 };
  const from = { name: gearName('climbers-kit', 'anchor'), by: fighter.id };
  return grant(battle, fighter, { anchored, until: 'escape' }, from, draw);
}

/** Whether a fighter has anchored itself, to undo that. */
export function isAnchored(fighter: Fighter): boolean {
  return anchorOf(fighter) !== undefined;
}

/** Has a fighter undo what it anchored itself by. */
export function unanchor(fighter: Fighter): Beat[] {
  return dropEffects(fighter, ({ boon }) => boon?.anchored !== undefined);
}

/** Those who were taken farther from where they anchored themselves than that lets anybody go are anchored no more. */
export function slipAnchors(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) => (offTether(battle, one)(one.at) ? unanchor(one) : []));
}

/** What is on somebody that has left the place it anchored itself at for good, which it took its kit from. */
export function withoutAnchor(effects: readonly EffectOn[]): EffectOn[] {
  return effects.filter(({ boon }) => boon?.anchored === undefined);
}

/** Whether a fighter has a rope to let down into a pit, or a ladder long enough for that. */
export function hasRopeFor(battle: Battle, fighter: Fighter, pit: Snare): boolean {
  if (isTagged(fighter.creature, ROPE_OF_ITS_OWN)) return true;
  if (battle.goods === undefined) return isTagged(fighter.creature, ROPED);
  if (!hasGoodsAtHand(battle, fighter)) return false;
  if (firstLeft(battle, ['rope', 'silk-rope'])) return true;
  return depthOf(pit) <= LADDER_FEET && goodsLeft(battle, 'ladder') > 0;
}

/**
 * The pit a fighter down in it may throw a hook up out of with a rope tied to that, by the newer rules, where nothing
 * hangs down into it yet.
 */
function pitToHook(battle: Battle, fighter: Fighter): Snare | undefined {
  if (battle.edition === '5.1' || !pitOf(battle.ground, fighter)) return undefined;
  const pit = pitUnder(battle, fighter);
  if (!pit || pit.roped || -(fighter.up ?? 0) > HOOK_FEET) return undefined;
  const hasBoth = goodsLeft(battle, 'grappling-hook') > 0 && firstLeft(battle, ['rope', 'silk-rope']) !== undefined;
  return hasBoth ? pit : undefined;
}

/** Whether a fighter may throw a hook up out of the pit it is down in. */
export function mayHook(battle: Battle, fighter: Fighter): boolean {
  return pitToHook(battle, fighter) !== undefined;
}

/** What it takes for a hook a fighter throws to catch, and how likely that is. */
export function hookOdds(battle: Battle, fighter: Fighter): { check: typeof TO_CATCH; chance: number } {
  return { check: TO_CATCH, chance: chanceOfCheck(battle, fighter, TO_CATCH, TO_CATCH.dc) };
}

/**
 * Has a fighter throw a hook up out of the pit it is down in: where it catches, the rope tied to it hangs down there.
 */
export function throwHook(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const pit = pitToHook(battle, fighter);
  if (!pit) return [];
  const name = gearName('grappling-hook', 'hook');
  const { ability, dc } = TO_CATCH;
  const roll = rollCheck(battle, fighter, { ...TO_CATCH, name }, draw);
  const made = roll.total >= dc;
  if (made) pit.roped = true;
  return [{ is: 'save', who: fighter.id, name, ability, dc, roll, made, check: true }];
}

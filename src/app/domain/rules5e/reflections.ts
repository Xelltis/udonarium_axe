import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, foesOf, hasBoon, homeOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { chanceToSave } from '@axe/domain/rules5e/battle-rolls';
import { canSee } from '@axe/domain/rules5e/conditions';
import { goodsLeft, hasGoodsAtHand } from '@axe/domain/rules5e/gear-held';
import { againstOf } from '@axe/domain/rules5e/harm';
import { isBright } from '@axe/domain/rules5e/light-sources';
import type { SaveAsked, SmallAction } from '@axe/domain/rules5e/rules-data';
import { mightOf } from '@axe/domain/rules5e/summons';
import { hasToolsAtHand } from '@axe/domain/rules5e/thieves-tools';

/** How far off a creature is caught by its own look in what gives that back, in feet. */
const CAUGHT_FEET = 30;

/** Holding up a mirror one carries, for a creature whose look is a danger to look into, till one’s next turn. */
const HOLDING_UP: SmallAction = {
  kind: 'gives',
  name: 'Hold Up a Mirror',
  text: '',
  gives: { mirrors: true, until: 'targetStart' },
};

/** A look that is a danger to look into, by its name and what it asks. */
type Gaze = SaveAsked & { name: string };

/** What a creature may ask of itself by its own look, where it sees that given back (see `SaveAsked.mirrored`). */
function gazeOf({ creature }: Fighter): Gaze | undefined {
  const all = [...(creature.traits ?? []), ...(creature.bonus ?? []), ...(creature.actions ?? [])];
  return all.find((one): one is typeof one & Gaze => 'mirrored' in one && one.mirrored === true);
}

/**
 * Whether a creature sees itself in a mirror somebody holds up: in one near enough, in bright light, or in one held up in
 * some cells its look falls on, however it is lit there.
 */
export function seesItself(battle: Battle, gazer: Fighter, cells?: ReadonlySet<number>): boolean {
  const { grid } = battle.ground;
  return battle.fighters.some((one) => {
    if (one === gazer || !isUp(one) || !hasBoon(one, 'mirrors') || !canSee(battle, gazer, one)) return false;
    if (cells) return footprintOf(grid, one).some((cell) => cells.has(cell));
    return feetBetween(grid, gazer, one) <= CAUGHT_FEET && isBright(battle, one);
  });
}

/**
 * Whether somebody has a mirror to hold up: one its party has that nobody else holds up now, or, by the older rules,
 * the one on a handle there is among thieves’ tools.
 */
function hasMirror(battle: Battle, fighter: Fighter): boolean {
  if (battle.edition === '5.1' && hasToolsAtHand(battle, fighter)) return true;
  const heldUp = battle.fighters.filter((one) => homeOf(one) === 'party' && hasBoon(one, 'mirrors')).length;
  return hasGoodsAtHand(battle, fighter) && goodsLeft(battle, 'mirror') > heldUp;
}

/** The holding up of a mirror, for one that has any, while a foe is about whose look it would turn back on it. */
export function mirrorDeeds(battle: Battle, fighter: Fighter): SmallAction[] {
  const isOfUse = hasMirror(battle, fighter) && canAct(fighter) && !hasBoon(fighter, 'mirrors');
  return isOfUse && foesOf(battle, fighter).some((foe) => isUp(foe) && gazeOf(foe)) ? [HOLDING_UP] : [];
}

/** What holding up a mirror is worth to a fighter: as much of each foe that would see itself in it as its save is bad. */
export function worthOfMirror(battle: Battle, fighter: Fighter): number {
  const holding = {
    ...fighter,
    effects: [...fighter.effects, { name: '', from: fighter.id, boon: HOLDING_UP.gives! }],
  };
  const held = { ...battle, fighters: battle.fighters.map((one) => (one === fighter ? holding : one)) };
  return foesOf(battle, fighter).reduce((sum, foe) => {
    const gaze = isUp(foe) ? gazeOf(foe) : undefined;
    if (!gaze?.save || !seesItself(held, foe)) return sum;
    const against = againstOf(gaze, { name: gaze.name, origin: foe }, foe.id);
    return sum + (1 - chanceToSave(battle, foe, gaze.save, gaze.dc ?? 0, against)) * (mightOf(foe.creature) / 2);
  }, 0);
}

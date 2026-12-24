import type { AskOption } from '@axe/domain/rules5e/asking';
import { decide } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Corrodible, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { isTagged } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { disarm, mostMissedOf, shareLostWithout, weaponsHeldBy } from '@axe/domain/rules5e/dropped-weapons';
import { isOwn } from '@axe/domain/rules5e/gear-kit';
import { type DamagePart, type EffectFrom, grant } from '@axe/domain/rules5e/harm';
import { type Spell } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { isWeaponOf, isWornOf } from '@axe/domain/rules5e/wearing';

/** What one is under by whose object is heated (see `BoonGiven.heated`). */
type HeatedOn = EffectOn & { boon: { heated: Corrodible } };

/** What glowing metal keeps its holder from doing well, till the next turn of whoever heats it begins. */
const SMARTING = { attacksBadly: true, checksBadly: true, until: 'sourceStart' } as const;

/**
 * The things of metal somebody wears and holds, that it cannot be rid of at once before those it can: its armour, its
 * shield, and its weapons. Nobody knows of a character of somebody's own what it wears.
 */
export function metalsOf(battle: Battle, target: Fighter): Corrodible[] {
  const isClad = !isOwn(target.creature) && isWornOf(target.creature, 'metal', 'armour');
  const weapons = weaponsHeldBy(battle, target).filter((name) => isWeaponOf(name, 'metal'));
  return [
    ...(isClad ? [{ what: 'armour' } as const] : []),
    ...(isClad && isTagged(target, 'shield') ? [{ what: 'shield' } as const] : []),
    ...weapons.map((item): Corrodible => ({ what: 'weapon', item })),
  ];
}

const idOf = ({ what, item }: Corrodible): string => (item === undefined ? what : `${what}/${item}`);

function heatOn({ effects }: Fighter, spell: string, caster: string): HeatedOn | undefined {
  return effects.find(
    (one): one is HeatedOn => one.name === spell && one.from === caster && one.boon?.heated !== undefined
  );
}

/** Whether somebody wears or holds what is heated of its yet. */
function isTouching(battle: Battle, target: Fighter, { boon }: HeatedOn): boolean {
  return metalsOf(battle, target).some((one) => idOf(one) === idOf(boon.heated));
}

/** Who is touching what a spell of a caster's heats, and so is burnt by it as it glows once more, if anybody. */
export function touchingHeat(battle: Battle, caster: Fighter, spell: string): Fighter | undefined {
  return battle.fighters.find((one) => {
    const on = !one.dead && !one.gone && heatOn(one, spell, caster.id);
    return on && isTouching(battle, one, on);
  });
}

/**
 * Whether a caster may have what a spell of its left heated glow once more: somebody is touching it, no farther off than
 * the spell reaches where that is asked (see `StaysAsked.inRange`).
 */
export function mayHeatOn(battle: Battle, caster: Fighter, { range = 0, stays }: Spell, left: StandingSpell): boolean {
  const one = touchingHeat(battle, caster, left.spell);
  return one !== undefined && (!stays?.inRange || feetBetween(battle.ground.grid, caster, one) <= range);
}

/** Has a thing of metal somebody wears or holds glow, the one a caster picks; by itself the first there is. */
export function heat(battle: Battle, caster: Fighter, target: Fighter, from: EffectFrom, draw: Draw): Beat[] {
  if (heatOn(target, from.name, caster.id)) return [];
  const all = metalsOf(battle, target);
  const missed = mostMissedOf(battle, target);
  const best = all.find(({ what, item }) => what !== 'weapon' || item === missed) ?? all[0];
  if (!best) return [];
  const options = all.map((one): AskOption => ({ id: idOf(one), name: one.item ?? '', thing: one.what }));
  const about = { is: 'heats', who: caster.id, at: target.id, name: from.name } as const;
  const pick = all.length < 2 ? '' : decide(battle, caster, about, options, () => idOf(best));
  const { what, item } = all.find((one) => idOf(one) === pick) ?? best;
  return grant(battle, target, { heated: { what, ...(item ? { item } : {}) } }, from, draw);
}

/**
 * Has one burnt by what it wears or holds glowing let go of it on a failed save, where it is a weapon; and one that does
 * not, or cannot, attack and make its checks at a disadvantage till the next turn of whoever heats it begins. One that
 * took no harm of it does neither.
 */
export function smart(
  battle: Battle,
  caster: Fighter,
  target: Fighter,
  from: EffectFrom,
  taken: readonly DamagePart[],
  draw: Draw
): Beat[] {
  const on = heatOn(target, from.name, caster.id);
  if (!on || !from.save || !taken.some(({ amount }) => amount > 0)) return [];
  const { what, item } = on.boon.heated;
  const beats: Beat[] = [];
  if (what === 'weapon') {
    const { ability, dc } = from.save;
    const save = rollSave(battle, target, ability, dc, { name: from.name, by: caster.id, spell: true }, draw);
    beats.push(save.beat);
    if (!save.made) return [...beats, ...disarm(battle, target, target, 0, 0, { at: target.at, item })];
  }
  return [...beats, ...grant(battle, target, SMARTING, from, draw)];
}

/** Whether a weapon of somebody's is glowing with heat, so that it is better left where it lies. */
export function isGlowing({ effects }: Fighter, weapon: string): boolean {
  return effects.some(({ boon }) => boon?.heated?.what === 'weapon' && boon.heated.item === weapon);
}

/** What attacking at a disadvantage in armour that glows counts for, a share of a fight as a condition is. */
const IN_GLOWING = 0.35;

/** What a weapon that glows counts for in the hand, such a share, besides what the one who drops it loses. */
const GLOWING = 0.15;

/**
 * What it counts for that a thing of metal of somebody's glows, a share of a fight as a condition is: the most where that
 * one cannot be rid of it.
 */
export function shareOfHeat(battle: Battle, target: Fighter): number {
  const [first] = metalsOf(battle, target);
  if (!first) return 0;
  if (first.what !== 'weapon') return IN_GLOWING;
  const missed = mostMissedOf(battle, target);
  return GLOWING + (missed ? shareLostWithout(battle, target, missed) * GLOWING : 0);
}

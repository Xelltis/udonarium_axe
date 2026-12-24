import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { cellsOfArea, feetBetween } from '@axe/domain/rules5e/battle-ground';
import { caughtIn } from '@axe/domain/rules5e/blows';
import { askSaves, inflict } from '@axe/domain/rules5e/harm';
import { breakItem } from '@axe/domain/rules5e/item-charges';
import { wholeOfPart } from '@axe/domain/rules5e/item-stores';
import { storeNamed } from '@axe/domain/rules5e/magic-items';
import type { EffectArea, SaveAsked, StaffBroken } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';

/** How far a staff that is broken bursts, in feet, and how hard it is to get out of the way of. */
const BURST: EffectArea = { shape: 'emanation', size: 30 };
const DC = 17;
/** How many times over its charges it harms whoever broke it, unless that takes them off to another plane. */
const OWN_TIMES = 16;
/** How many feet farther off each of the shares of what it deals the others reaches. */
const EACH_FEET = 10;

/** How many charges a staff somebody has holds yet. */
export function chargesLeft({ edition }: Pick<Battle, 'edition'>, { used }: Fighter, id: string): number {
  return Math.max(0, (storeNamed(id, edition)?.most ?? 0) - (used[id] ?? 0));
}

/**
 * Has somebody break a staff of theirs, which is gone, letting loose whatever magic it holds yet: it bursts about them,
 * and takes them off to another plane out of that, or harms them the worst, as likely one as the other. `name` is what
 * that is told by, the staff itself or a part of it.
 */
export function breakStaff(battle: Battle, holder: Fighter, name: string, times: StaffBroken, draw: Draw): Beat[] {
  const { id } = wholeOfPart(name);
  const { grid } = battle.ground;
  const charges = chargesLeft(battle, holder, id);
  const { caught } = caughtIn(battle, holder, BURST, holder.at, {}, false);
  const beats: Beat[] = [
    {
      is: 'use',
      who: holder.id,
      name,
      as: 'action',
      targets: caught.map((one) => one.id),
      area: BURST,
      aim: holder.at,
      cells: cellsOfArea(battle.ground, BURST, holder, holder.at),
      types: ['force'],
    },
    ...breakItem(battle, holder, id, 'gone'),
  ];
  const from = { name, by: holder.id };
  const magical = { magical: true };
  const shareOf = (one: Fighter): number =>
    Math.min(times.length - 1, Math.max(0, Math.ceil(feetBetween(grid, holder, one) / EACH_FEET) - 1));
  const shares = caught.map((one) => [one, times[shareOf(one)]] as const);
  if (rollDie(2, draw) === 1) {
    beats.push({ is: 'works', who: holder.id, name, wrought: { is: 'left', many: 0 } });
    beats.push(...inflict(battle, holder, holder, { away: true }, { ...from, ownWay: name }, magical, draw));
  } else {
    const damage = [{ dice: `${OWN_TIMES * charges}`, type: 'force' as const }];
    beats.push(...inflict(battle, holder, holder, { damage }, from, magical, draw));
  }
  for (const one of new Set(times)) {
    const those = shares.flatMap(([whom, share]) => (share === one ? [whom] : []));
    if (those.length < 1) continue;
    const asked: SaveAsked = {
      save: 'dex',
      dc: DC,
      fail: { damage: [{ dice: `${one * charges}`, type: 'force' }] },
      half: true,
      byMagic: true,
      area: BURST,
    };
    beats.push(...askSaves(battle, holder, those, asked, { name, origin: holder }, draw));
  }
  return beats;
}

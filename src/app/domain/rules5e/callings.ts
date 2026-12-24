import type { AdventurerRole } from '@axe/domain/rules5e/adventurer-features';
import type { Creature } from '@axe/domain/rules5e/rules-data';

/** What of a creature tells what callings it follows, and how far it has come in each. */
type Following = Pick<Creature, 'id' | 'cr' | 'callings'>;

/** The level somebody has in a calling, which is all the level it has for one that follows no other; none in any other. */
export function levelIn({ id, cr, callings }: Following, calling: AdventurerRole): number {
  if (callings) return callings[calling] ?? 0;
  return id === calling ? cr : 0;
}

/** Whether somebody follows one of some callings, by itself or beside others. */
export function followsAny({ id, callings }: Omit<Following, 'cr'>, some: readonly string[]): boolean {
  return callings ? Object.keys(callings).some((one) => some.includes(one)) : some.includes(id);
}

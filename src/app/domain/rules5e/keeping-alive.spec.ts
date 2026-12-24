import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { hurt } from '@axe/domain/rules5e/harm';
import { keepAlive } from '@axe/domain/rules5e/keeping-alive';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

/** One that lies dying with so many death saves failed, and somebody beside it, or so many cells off. */
function beside(me: Creature, failed = 0, off = 1): { battle: Battle; me: Fighter; friend: Fighter } {
  const battle = battleOf([
    ['me', me, 5, 5],
    ['friend', dummy(), 5 + off, 5],
  ]);
  const friend = fighterIn(battle, 'friend');
  hurt(battle, friend, [{ type: 'slashing', amount: friend.hp }], { by: 'pit', name: 'Pit' }, rolls());
  friend.failed = failed;
  return { battle, me: fighterIn(battle, 'me'), friend };
}

const named = (beats: readonly Beat[] | undefined): string[] =>
  (beats ?? []).flatMap((beat) => (beat.is === 'save' ? [beat.name] : []));

describe('keeping a friend from dying', () => {
  it('is a check of medicine for one that has nothing else, however near to death the friend is', () => {
    for (const failed of [0, 2]) {
      const { battle, me, friend } = beside(dummy(), failed);
      expect(named(keepAlive(battle, me, friend, rolls([15, 20])))).toEqual(['First Aid']);
      expect(friend.steady).toBe(true);
    }
  });

  it('is what sees to it for sure and costs nothing before all else', () => {
    for (const failed of [0, 2]) {
      const { battle, me, friend } = beside(casterOf({ 'spare-the-dying': 0, 'cure-wounds': 1 }), failed);
      keepAlive(battle, me, friend, rolls([1, 20]));
      expect([friend.steady, friend.hp, me.used['slot:1']]).toEqual([true, 0, undefined]);
    }
  });

  it('is a check while there is time for one, and healing out of the least slot with death at the door', () => {
    const healer = casterOf({ 'cure-wounds': 1, 'mass-healing-word': 3 });
    const early = beside(healer, 1);
    keepAlive(early.battle, early.me, early.friend, rolls([1, 20]));
    expect([early.friend.hp, early.me.used['slot:1']]).toEqual([0, undefined]);
    const late = beside(healer, 2);
    keepAlive(late.battle, late.me, late.friend, rolls());
    expect(late.friend.hp).toBeGreaterThan(0);
    expect(late.me.used).toMatchObject({ 'slot:1': 1 });
  });

  it('is healing from afar where that is all that gets there, and nothing where nothing does', () => {
    const far = beside(casterOf({ 'healing-word': 1 }), 0, 4);
    keepAlive(far.battle, far.me, far.friend, rolls());
    expect(far.friend.hp).toBeGreaterThan(0);
    const { battle, me, friend } = beside(dummy(), 0, 4);
    expect(keepAlive(battle, me, friend, rolls())).toBeUndefined();
  });
});

import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside, itemsAside, secondsAside } from '@axe/domain/rules5e/casting-aside';
import { GONE } from '@axe/domain/rules5e/conditions';
import { potionFor } from '@axe/domain/rules5e/potions-aside';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

/** Three of one side: `a` with a friend beside and another ten cells off, and what their pouch holds. */
function carrying(pouch: Record<string, number>, edition: RulesEdition = '5.2.1'): Battle {
  const battle = battleOf(
    [
      ['a', dummy(), 2, 5],
      ['near', dummy(), 6, 5],
      ['far', dummy(), 16, 5],
    ],
    { edition, pouch }
  );
  battle.turn = '';
  return battle;
}

/** Leaves somebody lying at death's door. */
function fell(one: Fighter): void {
  one.hp = 0;
  one.saved = 0;
  one.failed = 0;
}

describe('a potion with no fight on', () => {
  it.each(EDITIONS)('is drunk by whoever it is for, in the time it takes, by %s', (edition) => {
    const battle = carrying({ 'potion-of-healing': 2 }, edition);
    const a = fighterIn(battle, 'a');
    a.hp = 1;
    const pouring = potionFor(battle, a, 'potion-of-healing')!;
    expect([pouring.by, pouring.order.targets, pouring.order.to]).toEqual([a, ['a'], undefined]);
    expect(secondsAside(battle, a, pouring.order.key)).toBe(6);
    expect(doAside(battle, a, pouring.order, rolls())).not.toBeNull();
    expect(a.hp).toBeGreaterThan(1);
    expect(battle.pouch).toEqual({ 'potion-of-healing': 1 });
  });

  it('is poured by the nearest who can into one who is down, whom that one goes to', () => {
    const battle = carrying({ 'potion-of-healing': 1 });
    const [a, near] = ['a', 'near'].map((id) => fighterIn(battle, id));
    fell(a);
    const pouring = potionFor(battle, a, 'potion-of-healing')!;
    expect([pouring.by, pouring.order.targets]).toEqual([near, ['a']]);
    expect(doAside(battle, near, pouring.order, rolls())).not.toBeNull();
    expect([a.hp > 0, feetBetween(battle.ground.grid, near, a), battle.pouch]).toEqual([true, 5, {}]);
  });

  it('is poured by whoever is farther where the nearest is down as well, and by nobody where all are', () => {
    const battle = carrying({ 'potion-of-healing': 1 });
    const [a, near, far] = ['a', 'near', 'far'].map((id) => fighterIn(battle, id));
    fell(a);
    fell(near);
    expect(potionFor(battle, a, 'potion-of-healing')?.by).toBe(far);
    fell(far);
    expect(potionFor(battle, a, 'potion-of-healing')).toBeNull();
  });

  it('is wasted on nobody who lacks nothing, unless nobody knows what it is', () => {
    const battle = carrying({ 'potion-of-healing': 1, '?potion-of-healing': 1 });
    const a = fighterIn(battle, 'a');
    expect(potionFor(battle, a, 'potion-of-healing')).toBeNull();
    expect(potionFor(battle, a, '?potion-of-healing')?.by).toBe(a);
  });

  it('is there for nobody where the pouch has none, or where it is thrown rather than drunk', () => {
    const battle = carrying({ 'bead-of-force': 1 });
    const a = fighterIn(battle, 'a');
    a.hp = 1;
    expect([potionFor(battle, a, 'potion-of-healing'), potionFor(battle, a, 'bead-of-force')]).toEqual([null, null]);
  });
});

describe('what may be used of the pouch with no fight on', () => {
  it('is told by its name, the same as is offered among everything there is to do', () => {
    const battle = carrying({ 'potion-of-healing': 1, 'bead-of-force': 1, 'shield-1': 1 });
    const a = fighterIn(battle, 'a');
    const offered = asideUsesOf(battle, a).flatMap(({ sort, name }) => (sort === 'item' ? [name] : []));
    expect([...itemsAside(battle, a)].sort()).toEqual(['bead-of-force', 'potion-of-healing']);
    expect([...new Set(offered)].sort()).toEqual(['bead-of-force', 'potion-of-healing']);
  });

  it('leaves out what is read or thrown at a foe', () => {
    const battle = battleOf([['a', heroOf('wizard', 5), 5, 5]], {
      pouch: { 'spell-scroll/fireball': 1, 'spell-scroll/fire-bolt': 1 },
    });
    expect([...itemsAside(battle, fighterIn(battle, 'a'))]).toEqual(['spell-scroll/fireball']);
  });

  it('is nothing for one who is on another plane, away from the party', () => {
    const battle = carrying({ 'potion-of-healing': 1 });
    const a = fighterIn(battle, 'a');
    a.effects.push({ name: GONE, from: 'foe' });
    a.gone = true;
    expect(itemsAside(battle, a).size).toBe(0);
    expect(asideUsesOf(battle, a).filter(({ sort }) => sort === 'item')).toEqual([]);
  });
});

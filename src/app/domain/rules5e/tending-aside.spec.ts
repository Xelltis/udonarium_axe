import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { doAside } from '@axe/domain/rules5e/casting-aside';
import { armourOf } from '@axe/domain/rules5e/conditions';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { slotShareLeft, tendingOf } from '@axe/domain/rules5e/tending-aside';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

/** One of the party that heals, a friend so many cells off it, and nobody else. */
function pair(healer: Creature, cells = 1): { battle: Battle; me: Fighter; friend: Fighter } {
  const battle = battleOf([
    ['a', healer, 0, 0],
    ['b', dummy(), cells, 0],
  ]);
  return { battle, me: fighterIn(battle, 'a'), friend: fighterIn(battle, 'b') };
}

describe('what one who acts by itself does of its own accord with no fight on', () => {
  const healer = () => casterOf({ 'cure-wounds': 1, 'healing-word': 1 });

  it('heals one who has lost half their hit points out of the least slot, and nobody who has lost less', () => {
    const { battle, me, friend } = pair(healer());
    friend.hp = Math.floor(friend.maxHp / 2);
    const order = tendingOf(battle, me)!;
    expect(order).toMatchObject({ targets: ['b'] });
    expect(order.key).toMatch(/\/1$/);
    friend.hp = Math.floor(friend.maxHp / 2) + 1;
    expect(tendingOf(battle, me)).toBeNull();
  });

  it('walks up to whom it heals by touch, however far they are', () => {
    const { battle, me, friend } = pair(casterOf({ 'cure-wounds': 1 }), 15);
    friend.hp = 1;
    const order = tendingOf(battle, me)!;
    expect(order).toMatchObject({ targets: ['b'], to: 14 });
    expect(doAside(battle, me, order, rolls())).not.toBeNull();
    expect([me.at, friend.hp > 1, me.used['slot:1']]).toEqual([14, true, 1]);
  });

  it('keeps the last half of its slots for the fights to come, but for one who lies fallen', () => {
    const { battle, me, friend } = pair(healer());
    friend.hp = 1;
    const slots = me.creature.actions!.flatMap((one) => (one.kind === 'spells' ? Object.entries(one.slots ?? {}) : []));
    for (const [level, most] of slots) me.used[`slot:${level}`] = Number(level) > 1 ? most : 0;
    expect(slotShareLeft(me)).toBeLessThanOrEqual(0.5);
    expect(tendingOf(battle, me)).toBeNull();
    friend.hp = 0;
    expect(tendingOf(battle, me)).toMatchObject({ targets: ['b'] });
  });

  it('guards itself by magic for the day out of the first slot of it, where it wears no armour and is better for it', () => {
    for (const edition of RULES_EDITIONS) {
      const { battle, me } = pair(heroOf('wizard', 3, edition));
      const bare = armourOf(me);
      const order = tendingOf(battle, me)!;
      expect(order).toEqual({ key: 'action/spell/mage-armor/1', targets: ['a'] });
      doAside(battle, me, order, rolls());
      expect([armourOf(me) - bare, me.used['slot:1'], me.effects[0].turns ?? 0]).toEqual([3, 1, expect.any(Number)]);
      expect(tendingOf(battle, me)?.key ?? '').not.toContain('mage-armor');
    }
    const guards = (me: Creature, change: (one: Fighter) => void = () => undefined): boolean => {
      const one = pair(me);
      change(one.me);
      return tendingOf(one.battle, one.me)?.key.includes('mage-armor') ?? false;
    };
    const wizard = heroOf('wizard', 3);
    expect(guards(wizard)).toBe(true);
    expect(guards(wizard, (one) => (one.used['slot:1'] = 1))).toBe(false);
    expect(guards({ ...wizard, wears: 'padded' })).toBe(false);
    expect(guards({ ...wizard, ac: 20 })).toBe(false);
  });

  it('gets its slots back by a rite of its own once half of them are spent, before it heals anybody', () => {
    const { battle, me, friend } = pair(heroOf('warlock', 5));
    friend.hp = 1;
    me.used['slot:3'] = 1;
    expect(tendingOf(battle, me)).toEqual({ key: 'action/deed/Magical Cunning' });
    doAside(battle, me, tendingOf(battle, me)!, rolls());
    expect(me.used['slot:3']).toBe(0);
    me.used['slot:3'] = 2;
    expect(tendingOf(battle, me)?.key).not.toBe('action/deed/Magical Cunning');
  });

  it('gets the best slot a pearl of power gives back, once half of them are spent', () => {
    const { battle, me } = pair(withGear(casterOf({ 'cure-wounds': 1 }), ['pearl-of-power']));
    me.used = { 'slot:1': 1, 'slot:2': 1 };
    expect(tendingOf(battle, me)).toBeNull();
    me.used = { 'slot:1': 4, 'slot:2': 1, 'slot:6': 1, 'slot:7': 1, 'slot:8': 1, 'slot:9': 1 };
    expect(tendingOf(battle, me)).toEqual({ key: 'action/deed/pearl-of-power/2' });
    doAside(battle, me, tendingOf(battle, me)!, rolls());
    expect([me.used['slot:2'], me.used['slot:1'], tendingOf(battle, me)]).toEqual([0, 4, null]);
  });

  it('sees to the one who is worst off first, and to nobody dead or of the other side', () => {
    const battle = battleOf([
      ['a', healer(), 0, 0],
      ['b', dummy(), 1, 0],
      ['c', dummy(), 2, 0],
      ['foe', dummy(), 4, 0],
    ]);
    const [me, b, c, foe] = ['a', 'b', 'c', 'foe'].map((id) => fighterIn(battle, id));
    [b.hp, c.hp, foe.hp] = [3, 1, 1];
    expect(tendingOf(battle, me)?.targets).toEqual(['c']);
    c.hp = 0;
    c.dead = true;
    expect(tendingOf(battle, me)?.targets).toEqual(['b']);
    b.hp = b.maxHp;
    expect(tendingOf(battle, me)).toBeNull();
  });

  it('heals itself by what only it has, and lays on hands no more points than are missing', () => {
    const fighter = pair(heroOf('fighter', 5, '5.2.1'));
    fighter.friend.hp = 1;
    expect(tendingOf(fighter.battle, fighter.me)).toBeNull();
    fighter.me.hp = 5;
    expect(tendingOf(fighter.battle, fighter.me)).toEqual({ key: 'bonus/deed/Second Wind' });

    const paladin = pair(heroOf('paladin', 5, '5.2.1'));
    paladin.friend.hp = 10;
    paladin.friend.maxHp = 20;
    expect(tendingOf(paladin.battle, paladin.me)).toMatchObject({ targets: ['b'], amount: 10 });
  });
});

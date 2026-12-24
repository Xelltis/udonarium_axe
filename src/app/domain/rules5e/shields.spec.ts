import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { Battle } from '@axe/domain/rules5e/battle';
import { armourOf } from '@axe/domain/rules5e/conditions';
import type { ClothesOver } from '@axe/domain/rules5e/gear-armour';
import { gripOf } from '@axe/domain/rules5e/grips';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { DOFFED, DONNED, mayDoffShield, mayDonShield, SHIELD } from '@axe/domain/rules5e/shields';
import { clothesOf } from '@axe/domain/rules5e/wearing';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const DON = 'action/plain/don';
const DOFF = 'action/plain/doff';

describe.each(EDITIONS)('a shield in a fight, by the %s rules', (edition) => {
  const made = (role: AdventurerRole, { armour = null, shield = false }: ClothesOver): Creature =>
    adventurerOf(role, 5, edition, { spells: rulesShelf(edition).spells, seed: 'shield', clothes: { armour, shield } });

  /** A fight one of a calling is in, in some clothes, with some shields among what the party has. */
  function fight(role: AdventurerRole, clothes: ClothesOver, shields = 1) {
    const battle: Battle = battleOf(
      [
        ['me', made(role, clothes), 5, 5],
        ['foe', dummy({ hp: 100 }), 9, 5],
      ],
      { edition }
    );
    battle.goods = shields > 0 ? { shield: shields } : {};
    battle.redress = ({ creature }, { armour, shield }) => {
      const on = clothesOf(creature);
      return made(role, {
        armour: armour === undefined ? on.armour : (armour ?? undefined),
        shield: shield ?? on.shield,
      });
    };
    return { battle, me: fighterIn(battle, 'me') };
  }

  const offers = ({ battle, me }: ReturnType<typeof fight>): string[] =>
    handUsesOf(battle, me).flatMap(({ key, isReady }) => (isReady && [DON, DOFF].includes(key) ? [key] : []));

  it('is taken up out of what the party has with an action, and put down among it with another', () => {
    const one = fight('fighter', { armour: 'chain-mail' });
    const { battle, me } = one;
    expect(offers(one)).toEqual([DON]);
    const bare = armourOf(me);
    me.grip = [];
    expect(doByHand(battle, me, { key: DON }, rolls())).toContainEqual(
      expect.objectContaining({ is: 'use', name: 'Don Shield', as: 'action' })
    );
    expect([armourOf(me), me.creature.wears, battle.goods, me.spent.action]).toEqual([
      bare + 2,
      'chain-mail',
      {},
      true,
    ]);
    expect(battle.gearCame).toEqual([{ who: 'me', id: SHIELD, as: DONNED }]);
    me.spent.action = false;
    expect(offers(one)).toEqual([DOFF]);
    doByHand(battle, me, { key: DOFF }, rolls());
    expect([armourOf(me), battle.goods]).toEqual([bare, { shield: 1 }]);
    expect(battle.gearCame).toContainEqual({ who: 'me', id: SHIELD, as: DOFFED });
  });

  it('takes a hand, for which what is in the way of it is put away or let fall', () => {
    const { battle, me } = fight('fighter', { armour: 'chain-mail' });
    const [first] = me.creature.actions!.flatMap((one) => (one.kind === 'attack' ? [one.name] : []));
    me.grip = [first, first];
    doByHand(battle, me, { key: DON }, rolls());
    expect(me.creature.tags).toContain('shield');
    expect(gripOf(battle, me).length).toBeLessThan(2);
  });

  it('changes how a monk without armour goes and strikes, for as long as it holds one', () => {
    const { battle, me } = fight('monk', {});
    const free = { ac: armourOf(me), walk: me.creature.speed.walk };
    me.grip = [];
    doByHand(battle, me, { key: DON }, rolls());
    expect(me.creature.speed.walk).toBeLessThan(free.walk);
    expect(armourOf(me)).toBeLessThan(free.ac + 2);
    me.spent.action = false;
    doByHand(battle, me, { key: DOFF }, rolls());
    expect([armourOf(me), me.creature.speed.walk]).toEqual([free.ac, free.walk]);
  });

  it('is nothing for one the party has no shield for, in another shape, or whose clothes nobody can tell', () => {
    expect(offers(fight('fighter', { armour: 'chain-mail' }, 0))).toEqual([]);
    const { battle, me } = fight('fighter', { armour: 'chain-mail', shield: true });
    expect([mayDonShield(battle, me), mayDoffShield(battle, me)]).toEqual([false, true]);
    const shaped = { ...me, form: { id: 'wolf' } } as typeof me;
    expect(mayDoffShield(battle, shaped)).toBe(false);
    expect(mayDoffShield(battle, { ...me, unclad: 6 })).toBe(false);
    expect(mayDoffShield({ ...battle, redress: undefined }, me)).toBe(false);
    const monster = fighterIn(battle, 'foe');
    monster.creature = { ...monster.creature, tags: ['shield'] };
    expect(mayDoffShield(battle, monster)).toBe(false);
  });

  it('goes to what the party carries with whatever magic is in it, and is taken up out of that as well', () => {
    const { battle, me } = fight('fighter', { armour: 'chain-mail', shield: true }, 1);
    const plain = me.creature;
    battle.redress = ({ creature }, { shield }, taken) => {
      const dressed = made('fighter', { ...clothesOf(creature), ...(shield === undefined ? {} : { shield }) });
      return withGear(dressed, taken ? [taken] : [], edition);
    };
    me.creature = withGear(plain, ['shield-2'], edition);
    battle.pouch = { 'shield-1': 1, 'potion-of-healing': 1 };
    me.grip = [];
    doByHand(battle, me, { key: DOFF }, rolls());
    expect([battle.goods, battle.gearCame]).toEqual([{ shield: 1 }, [{ who: 'me', id: SHIELD, as: DOFFED }]]);
    battle.pouch = { 'shield-1': 1, 'shield-2': 1, 'potion-of-healing': 1 };
    me.spent.action = false;
    doByHand(battle, me, { key: DON }, rolls());
    expect([armourOf(me) - plain.ac, me.creature.gear, battle.goods]).toEqual([2, ['shield-2'], { shield: 1 }]);
    expect(battle.gearCame).toContainEqual({ who: 'me', id: 'shield-2', as: DONNED });
  });
});

import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { strike } from '@axe/domain/rules5e/blows';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { letsFieldGo, raisedAgainst } from '@axe/domain/rules5e/protective-fields';
import type { AttackAction, Creature } from '@axe/domain/rules5e/rules-data';
import { isSealedOff } from '@axe/domain/rules5e/shutting';
import { mayStepTo } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const SHIELD = 'shield-of-the-cavalier';
const BASH = `${SHIELD}:bash`;
const FIELD = `${SHIELD}:field`;
const MACE: AttackAction = {
  kind: 'attack',
  name: 'Maul',
  text: '',
  to: 'melee',
  bonus: 6,
  reach: 5,
  hit: { damage: [{ dice: '6d6', type: 'bludgeoning' }] },
};
const at = (col: number, row: number): number => row * 20 + col;

const cavalier = (hp?: number): Creature => {
  const { spells } = rulesShelf('5.2.1');
  const clothes = { armour: 'plate', shield: true } as const;
  const made = withGear(adventurerOf('fighter', 5, '5.2.1', { spells, seed: 'cavalier', clothes }), [SHIELD]);
  return hp === undefined ? made : { ...made, hp };
};

describe('the blow struck with a shield of the cavalier', () => {
  function fight(over: Partial<Creature> = {}): { battle: Battle; me: Fighter; foe: Fighter } {
    const battle = battleOf([
      ['me', cavalier(), 5, 5],
      ['foe', dummy({ hp: 200, ac: 5, ...over }), 6, 5],
    ]);
    return { battle, me: fighterIn(battle, 'me'), foe: fighterIn(battle, 'foe') };
  }

  const blows = ({ battle, me }: ReturnType<typeof fight>): string[] =>
    handUsesOf(battle, me).flatMap(({ key, isReady }) => (isReady && key.includes(BASH) ? [key] : []));

  it('is one of the attacks of the Attack action, once in each, and pushes and fells whoever it hits', () => {
    const one = fight();
    const { battle, me, foe } = one;
    const [key] = blows(one);
    expect(key).toBeDefined();
    const before = foe.hp;
    const beats = doByHand(battle, me, { key, targets: ['foe'] }, rolls([15, 20], [4, 6], [4, 6])) ?? [];
    expect(before - foe.hp).toBe(8 + 2 + 4);
    expect([foe.at, foe.effects.some(({ condition }) => condition === 'prone')]).toEqual([at(8, 5), true]);
    expect(beats.some(({ is }) => is === 'save')).toBe(false);
    foe.at = at(6, 5);
    expect(blows(one)).toEqual([]);
    expect(me.spent.pending?.reduce((sum, { times }) => sum + times, 0)).toBe(1);
  });

  it('fells nobody larger than whoever strikes, though it pushes them', () => {
    const one = fight({ size: 'large' });
    const [key] = blows(one);
    doByHand(one.battle, one.me, { key, targets: ['foe'] }, rolls([15, 20], [4, 6], [4, 6]));
    expect([one.foe.at !== at(6, 5), one.foe.effects.some(({ condition }) => condition === 'prone')]).toEqual([
      true,
      false,
    ]);
  });
});

describe('the field a shield of the cavalier puts up', () => {
  function fight(hp = 20): { battle: Battle; me: Fighter; friend: Fighter; foe: Fighter } {
    const battle = battleOf([
      ['foe', { ...casterOf({ fireball: 3 }), actions: [MACE, ...casterOf({ fireball: 3 }).actions!] }, 7, 5],
      ['me', cavalier(), 5, 5],
      ['friend', dummy({ hp }), 5, 6],
      ['foe2', dummy(), 6, 4],
    ]);
    const [me, friend, foe] = ['me', 'friend', 'foe'].map((id) => fighterIn(battle, id));
    return { battle, me, friend, foe };
  }

  it('has an attack at one it keeps come to nothing, and lets nothing in or out while it stands', () => {
    const { battle, me, friend, foe } = fight();
    foe.at = at(6, 6);
    const beats = strike(battle, foe, MACE, friend, rolls([19, 20], [6, 6]));
    expect(beats[0]).toEqual({ is: 'use', who: 'me', name: FIELD, as: 'reaction', targets: ['me'] });
    expect(beats).toContainEqual(expect.objectContaining({ is: 'attack', target: 'friend', hit: false }));
    expect([friend.hp, me.reacted, me.holding, me.used]).toEqual([20, true, FIELD, { [FIELD]: 1 }]);
    const far = { at: at(12, 12), span: 1 };
    expect([isSealedOff(battle, me, friend), isSealedOff(battle, me, far)]).toEqual([false, true]);
    expect([mayStepTo(battle, me, at(12, 12), 120), mayStepTo(battle, foe, at(12, 12), 120)]).toEqual([false, false]);
    const other = fighterIn(battle, 'foe2');
    const isHurt = (): boolean => strike(battle, other, MACE, me, rolls([19, 20])).some(({ is }) => is === 'hurt');
    expect(isHurt()).toBe(true);
    other.at = at(7, 4);
    expect(isHurt()).toBe(false);
  });

  it('keeps those inside of it from what an area does, and nobody else', () => {
    const { battle, me, friend } = fight();
    battle.fighters.push({ ...fighterIn(battleOf([['away', dummy({ hp: 60 }), 5, 9]]), 'away') });
    const beats = doByHand(
      battle,
      fighterIn(battle, 'foe'),
      { key: 'action/spell/fireball/3', at: at(5, 8) },
      () => 0.2
    );
    expect(beats?.some((beat) => beat.is === 'use' && beat.name === FIELD)).toBe(true);
    expect([me.hp === me.maxHp, friend.hp, fighterIn(battle, 'away').hp < 60]).toEqual([true, 20, true]);
  });

  it('is put up by one left to itself against what takes much of what is left, once till dawn, and let go of again', () => {
    const { battle, me, friend, foe } = fight(200);
    const about = { by: foe, name: 'Maul', harm: 21, is: 'aimed' } as const;
    expect(raisedAgainst(battle, [friend], about)).toBeNull();
    friend.hp = 30;
    me.holding = 'bless';
    expect(raisedAgainst(battle, [friend], about)).toBeNull();
    me.holding = undefined;
    const field = raisedAgainst(battle, [friend], about);
    expect([me, friend, foe].map((one) => field?.isKept(one))).toEqual([true, true, false]);
    expect(letsFieldGo(battle, me)).toBe(false);
    fighterIn(battle, 'foe2').at = at(15, 15);
    expect(letsFieldGo(battle, me)).toBe(true);
    me.reacted = false;
    expect(raisedAgainst(battle, [friend], about)).toBeNull();
  });

  it('is put up for nobody further off than beside its keeper, nor for a foe', () => {
    const { battle, friend, foe } = fight();
    const about = { by: foe, name: 'Maul', harm: 21, is: 'aimed' } as const;
    friend.at = at(5, 8);
    const beats: Beat[] = raisedAgainst(battle, [friend, fighterIn(battle, 'foe2')], about)?.beats ?? [];
    expect(beats).toEqual([]);
  });
});

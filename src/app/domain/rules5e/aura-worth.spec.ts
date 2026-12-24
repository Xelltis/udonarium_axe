import { worthOfLiving } from '@axe/domain/rules5e/aura-worth';
import type { AttackAction, BoonGiven } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

describe('worthOfLiving', () => {
  const AURA: BoonGiven = { wholeHp: true, resists: ['necrotic'], revives: 1 };
  const claw = (type: 'necrotic' | 'slashing'): AttackAction => ({
    kind: 'attack',
    name: 'Claw',
    text: '',
    to: 'melee',
    bonus: 4,
    reach: 5,
    hit: { damage: [{ dice: '2d6', type }] },
  });

  /** What the aura is worth to one with so many hit points out of 40, with a foe that deals a kind of harm. */
  function worth(hp: number, type: 'necrotic' | 'slashing', gift = AURA): number {
    const battle = battleOf([
      ['a', dummy({ hp: 40 }), 1, 1],
      ['foe', dummy({ actions: [claw(type)] }), 5, 1],
    ]);
    const one = fighterIn(battle, 'a');
    one.hp = hp;
    return worthOfLiving(gift, one, [fighterIn(battle, 'foe')]);
  }

  it('is the more the nearer one is to lying down, and the most for one that does', () => {
    expect([40, 20, 0].map((hp) => worth(hp, 'slashing'))).toEqual([1, 3, 14]);
  });

  it('is more where a foe deals what the aura halves, and only by an aura that keeps the most hit points whole', () => {
    expect(worth(40, 'necrotic')).toBe(5);
    expect(worth(40, 'necrotic', { ...AURA, wholeHp: undefined })).toBe(1);
  });
});

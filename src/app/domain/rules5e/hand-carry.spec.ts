import type { HandUse } from '@axe/domain/rules5e/hand';
import { carryChoiceOf } from '@axe/domain/rules5e/hand-carry';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

/** A blow struck with a weapon in one hand. */
function blow(name: string): AttackAction {
  return {
    kind: 'attack',
    name,
    text: '',
    to: 'melee',
    bonus: 5,
    reach: 5,
    hit: { damage: [{ dice: '1d8', type: 'slashing' }] },
  };
}

/** What telekinesis turned on a weapon in hand is to a hand, carrying it so many feet. */
function pulling(feet: number): HandUse {
  return {
    key: 'action/spell/telekinesis/5/object',
    as: 'action',
    sort: 'spell',
    name: 'telekinesis',
    asks: 'foe',
    most: 1,
    times: 1,
    slot: 5,
    way: 'object',
    carries: { feet },
    isReady: true,
  };
}

/** What telekinesis turned on a creature is to a hand, moving them so many feet. */
function gripping(feet: number): HandUse {
  return {
    ...pulling(feet),
    key: 'action/spell/telekinesis/5/creature',
    way: 'creature',
    carries: { feet, lifts: true },
  };
}

/** One who moves things beside a foe with a longsword and a dagger, of a size. */
function fight(size: 'medium' | 'large' = 'medium') {
  const battle = battleOf([
    ['me', dummy(), 5, 5],
    ['foe', dummy({ size, actions: [blow('Dagger'), blow('Longsword')] }), 6, 5],
  ]);
  return { battle, me: fighterIn(battle, 'me') };
}

describe('carryChoiceOf', () => {
  it('tells where what is pulled away may be put down, and the weapons to choose among', () => {
    const { battle, me } = fight();
    const choice = carryChoiceOf(battle, me, pulling(5), 'foe')!;
    expect(choice).toMatchObject({
      cells: [85, 86, 87, 105, 106, 107, 125, 126, 127],
      span: 1,
      lifts: false,
      weapons: ['Dagger', 'Longsword'],
    });
    expect([choice.putAt(85), choice.putAt(84), choice.liftAt(85)]).toEqual([85, null, 0]);
  });

  it('tells where one moved may be put, near enough and on nobody else, and how high they may be lifted there', () => {
    const { battle, me } = fight();
    const choice = carryChoiceOf(battle, me, gripping(10), 'foe')!;
    expect(choice).toMatchObject({ span: 1, lifts: true, weapons: [] });
    expect([106, 108, 105, 109].map((at) => choice.cells.includes(at))).toEqual([true, true, false, false]);
    expect([choice.liftAt(106), choice.liftAt(108), choice.liftAt(105)]).toEqual([10, 10, 0]);
    expect([choice.putAt(108), choice.putAt(105)]).toEqual([108, null]);
  });

  it('moves one of a larger space each part as far, and puts them by the first cell of it, which a press anywhere in it chooses', () => {
    const { battle, me } = fight('large');
    const choice = carryChoiceOf(battle, me, gripping(10), 'foe')!;
    expect(choice.span).toBe(2);
    expect([106, 108, 109, 104, 66, 46].map((at) => choice.cells.includes(at))).toEqual([
      true,
      true,
      false,
      false,
      true,
      false,
    ]);
    expect([choice.putAt(106), choice.putAt(129), choice.putAt(130), choice.liftAt(106)]).toEqual([106, 108, null, 10]);
  });

  it('reckons the spell as reaching from where the one who moves it would stand to do it', () => {
    const { battle, me } = fight();
    expect(carryChoiceOf(battle, me, pulling(5), 'foe', 118)!.cells).toEqual([86, 87, 106, 107, 126, 127]);
  });

  it('tells nothing for a use that carries nothing off, nor for nobody on the board', () => {
    const { battle, me } = fight();
    const { carries: _carries, ...other } = pulling(5);
    expect([carryChoiceOf(battle, me, other, 'foe'), carryChoiceOf(battle, me, pulling(5), 'nobody')]).toEqual([
      null,
      null,
    ]);
  });
});

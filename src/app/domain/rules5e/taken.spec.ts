import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { type DamagePart, hurt, takesAs } from '@axe/domain/rules5e/harm';
import type { Creature } from '@axe/domain/rules5e/rules-data';
import { amountTaken, shareTaken, takenAs, takingInTurn } from '@axe/domain/rules5e/taken';
import { thingParts } from '@axe/domain/rules5e/wall-sections';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const FIRE = ['fire' as const];

/** Deals somebody parts of one damage, and gives what of it was told. */
function dealt(
  creature: Partial<Creature>,
  parts: DamagePart[],
  from: Partial<Parameters<typeof hurt>[3]> = {}
): { target: Fighter; told: Extract<Beat, { is: 'hurt' }> } {
  const battle = battleOf([
    ['a', dummy({}), 2, 5],
    ['foe', dummy({ hp: 200, ...creature }), 8, 5],
  ]);
  const target = fighterIn(battle, 'foe');
  const beats = hurt(battle, target, parts, { name: 'Flames', by: 'a', ...from }, rolls());
  return { target, told: beats.find((beat): beat is Extract<Beat, { is: 'hurt' }> => beat.is === 'hurt')! };
}

describe('how much of a damage is taken', () => {
  it('is halved, rounded down, before it is doubled where both hold', () => {
    expect([23, 24, 1].map((amount) => amountTaken({ half: true, twice: true }, amount))).toEqual([22, 24, 0]);
    expect(
      [{}, { half: true }, { twice: true }, { none: true, twice: true }].map((how) => amountTaken(how, 23))
    ).toEqual([23, 11, 46, 0]);
    expect([{}, { half: true }, { twice: true }, { half: true, twice: true }, { none: true }].map(shareTaken)).toEqual([
      1, 0.5, 2, 1, 0,
    ]);
    expect([{}, { half: true }, { twice: true }, { half: true, twice: true }, { none: true }].map(takenAs)).toEqual([
      undefined,
      'half',
      'twice',
      'both',
      'none',
    ]);
  });

  it('is so of whoever both resists a kind and is weak to it', () => {
    const { target, told } = dealt({ resists: FIRE, vulnerable: FIRE }, [{ type: 'fire', amount: 23 }]);
    expect(target.hp).toBe(178);
    expect(told).toMatchObject({ amount: 22, parts: [{ type: 'fire', amount: 22, as: 'both' }] });
    expect(takesAs(target, 'fire', true)).toBe(1);
  });

  it('is so of whoever is weak to a kind and takes resistance to it as it comes', () => {
    const { told } = dealt({ vulnerable: FIRE }, [{ type: 'fire', amount: 23 }], { withstood: true });
    expect(told.parts).toEqual([{ type: 'fire', amount: 22, as: 'both' }]);
    const once = dealt({ resists: FIRE }, [{ type: 'fire', amount: 23 }], { withstood: true });
    expect(once.told.parts).toEqual([{ type: 'fire', amount: 11, as: 'half' }]);
  });

  it('is all of it, or twice, where nothing can be done against it', () => {
    const amounts = [
      { resists: FIRE },
      { immune: FIRE },
      { vulnerable: FIRE },
      { resists: FIRE, vulnerable: FIRE },
    ].map((creature) => dealt(creature, [{ type: 'fire', amount: 23 }], { unresisted: true }).told.amount);
    expect(amounts).toEqual([23, 23, 46, 46]);
  });

  it('is rounded once for all of a kind that is dealt at once, and by itself for each other kind', () => {
    const { told } = dealt({ resists: ['fire', 'cold'] }, [
      { type: 'fire', amount: 5 },
      { type: 'cold', amount: 5 },
      { type: 'fire', amount: 5 },
    ]);
    expect(told.parts.map(({ amount }) => amount)).toEqual([2, 2, 3]);
    expect(told.amount).toBe(7);
  });

  it('keeps apart what is taken otherwise', () => {
    const take = takingInTurn();
    expect([take({ half: true }, 'fire', 5), take({}, 'fire', 5), take({ half: true }, 'fire', 5)]).toEqual([2, 5, 3]);
  });

  it('is doubled first by whoever lays siege to a thing that halves it', () => {
    const battle = battleOf([['a', dummy({ traits: [{ name: 'Siege Monster', text: '', does: 'siege' }] }), 2, 5]]);
    const takes = { halves: true as const, vulnerable: FIRE };
    const parts = [{ type: 'fire' as const, amount: 11 }];
    expect(thingParts(battle, takes, parts, { by: 'a' })).toEqual([{ type: 'fire', amount: 22, as: 'both' }]);
    expect(thingParts(battle, takes, parts, {})).toEqual([{ type: 'fire', amount: 10, as: 'both' }]);
  });
});

import { partyLoad } from '@axe/domain/adventure/party-load';
import { writeRunPouch } from '@axe/domain/adventure/run-pouch';
import type { Fighter } from '@axe/domain/rules5e/battle';
import { battleOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

describe('partyLoad', () => {
  const strong = (str: number) => dummy({ scores: [str, 10, 10, 10, 10, 10] });
  const battle = battleOf([
    ['a', strong(10), 0, 0],
    ['b', strong(14), 1, 0],
    ['c', strong(20), 2, 0],
  ]);
  battle.goods = { rope: 3 };
  const [a, b, c] = ['a', 'b', 'c'].map((id) => fighterIn(battle, id));
  const pouch = (copper: number) =>
    writeRunPouch({ gold: Math.floor(copper / 100), change: copper % 100, items: {}, worn: {}, goods: { rope: 3 } });
  const loadOf = (cast: { band?: string; ally?: boolean; fighter: Fighter }[], copper = 0) =>
    partyLoad({ pouch: pouch(copper) }, cast as unknown as Parameters<typeof partyLoad>[1], battle);

  it('counts what heroes on their feet can carry, and neither foes nor whoever goes along with them', () => {
    expect(loadOf([{ fighter: a }, { fighter: b }]).most).toBe(360);
    expect(loadOf([{ fighter: a }, { fighter: b, band: 'x' }, { fighter: c, ally: true }]).most).toBe(150);
    b.hp = 0;
    expect(loadOf([{ fighter: a }, { fighter: b }]).most).toBe(150);
    b.hp = b.creature.hp;
  });

  it('has the animals of the party carry their share, but none a spell has called up', () => {
    const most = (over: Partial<Fighter>, is: Parameters<typeof dummy>[0] = {}): number => {
      const [mule] = battleOf([
        ['mule', dummy({ type: 'beast', scores: [14, 10, 10, 10, 10, 10], ...is }), 0, 0],
      ]).fighters;
      return loadOf([{ fighter: a }, { ally: true, fighter: { ...mule, ...over } as Fighter }]).most;
    };
    expect(most({})).toBe(360);
    expect(most({ called: { id: 'riding-horse' } })).toBe(150);
    expect(most({ hp: 0 })).toBe(150);
    expect(most({}, { type: 'humanoid' })).toBe(150);
  });

  it('weighs what animals have on with the rest', () => {
    const saddled = { ...a, clad: ['saddle-exotic', 'saddlebags'] } as Fighter;
    expect(loadOf([{ fighter: saddled }]).load - loadOf([{ fighter: a }]).load).toBe(40);
  });

  it('counts what they have between them, the money with it, fifty pieces to a pound', () => {
    const { load } = loadOf([{ fighter: a }]);
    expect(load).toBeGreaterThan(0);
    expect(loadOf([{ fighter: a }], 50 * 100).load).toBe(load + 1);
  });
});

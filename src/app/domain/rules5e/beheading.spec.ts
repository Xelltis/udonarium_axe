import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { keepsHeads, takeHead } from '@axe/domain/rules5e/beheading';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

function met(over: Partial<Creature> = {}, edition: RulesEdition = '5.2.1'): { battle: Battle; foe: Fighter } {
  const battle = battleOf(
    [
      ['me', dummy(), 5, 5],
      ['foe', dummy({ hp: 100, ...over }), 6, 5],
    ],
    { edition }
  );
  return { battle, foe: fighterIn(battle, 'foe') };
}

const RESISTANCE = { name: 'Legendary Resistance', text: '', does: 'legendaryResistance', perDay: 1 } as const;

describe('losing a head', () => {
  it('is death for one that has but one, who is without it from then on', () => {
    const { battle, foe } = met();
    const beats = takeHead(battle, foe, rolls());
    expect([foe.dead, foe.headless]).toEqual([true, true]);
    expect(beats.length).toBeGreaterThan(0);
    expect(takeHead(battle, foe, rolls())).toEqual([]);
  });

  it('is nothing to one out of the world', () => {
    const { battle, foe } = met();
    foe.gone = true;
    expect(takeHead(battle, foe, rolls())).toEqual([]);
    expect(foe.headless).toBeUndefined();
  });

  it('leaves one of several with the rest, counted for the shape it is in', () => {
    const { battle, foe } = met({ id: 'ettin' });
    takeHead(battle, foe, rolls());
    expect([foe.dead ?? false, foe.heads]).toEqual([false, expect.objectContaining({ of: 'ettin', left: 1 })]);
    foe.creature = dummy({ id: 'chimera' });
    takeHead(battle, foe, rolls());
    expect([foe.dead ?? false, foe.heads?.left]).toEqual([false, 2]);
    foe.heads = { of: 'chimera', left: 1, lost: 2 };
    takeHead(battle, foe, rolls());
    expect(foe.dead).toBe(true);
  });

  it('is kept from it by legendary resistance as often as that lasts, which is told, by 5.2.1', () => {
    const { battle, foe } = met({ traits: [RESISTANCE] });
    expect(keepsHeads(battle, foe)).toEqual({
      keeps: true,
      beats: [{ is: 'use', who: 'foe', name: RESISTANCE.name, as: 'trait', targets: [] }],
    });
    expect(keepsHeads(battle, foe)).toEqual({ keeps: false, beats: [] });
    const older = met({ traits: [RESISTANCE] }, '5.1');
    expect(keepsHeads(older.battle, older.foe).keeps).toBe(false);
  });
});

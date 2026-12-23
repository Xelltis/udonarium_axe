import { goldSetOutWith, goodsOfOldSeat, goodsSetOutWith } from '@axe/domain/adventure/goods-at-first';
import type { RulesKey } from '@axe/domain/adventure/rules-key';
import { FIRST_ARMS } from '@axe/domain/rules5e/kits';
import { FOR_GOLD, setsOutAnyhow, setsOutWith } from '@axe/domain/rules5e/starting-packs';
import { heroOf } from '@axe/testing/rules5e-adventurers';
import { casterOf, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const fighter: RulesKey = { edition: '5.2.1', role: 'fighter', level: 1, seed: 'k2' };
const wizard: RulesKey = { edition: '5.2.1', role: 'wizard', level: 1, seed: 'k2', picks: { [FIRST_ARMS]: FOR_GOLD } };
const party = [
  { key: fighter, creature: heroOf('fighter', 1) },
  { key: wizard, creature: heroOf('wizard', 1) },
];

describe('what a party sets out on an adventure with', () => {
  it('is what each of them does, one of somebody’s own with the pack of an explorer and no gold told of', () => {
    const goods = goodsSetOutWith([...party, { key: { edition: '5.2.1', own: true } }], '5.2.1');
    const one = setsOutWith('5.2.1', { role: 'fighter', creature: party[0].creature });
    expect(goods['torch']).toBe((one['torch'] ?? 0) + (setsOutAnyhow('5.2.1')['torch'] ?? 0));
    expect(goldSetOutWith([...party, { key: { edition: '5.2.1', own: true } }], '5.2.1')).toBe(4 + 14 + 55 + 8);
  });
});

describe('what an adventure begun before anybody wrote its goods down has', () => {
  const { spellOf } = rulesShelf('5.2.1');
  const caster = (spells: Record<string, number>) => ({ key: fighter, creature: casterOf(spells) });
  const materials = (goods: Readonly<Record<string, number>>) =>
    Object.fromEntries(Object.entries(goods).filter(([id]) => id.startsWith('material/')));

  it('is what they set out with, and what their spells take and do not use up, once for all of them', () => {
    const goods = goodsOfOldSeat(
      [
        caster({ scrying: 5, 'legend-lore': 5, revivify: 3 }),
        caster({ scrying: 5, 'programmed-illusion': 6, bless: 1 }),
      ],
      '5.2.1',
      spellOf
    );
    expect(goods).toMatchObject(goodsSetOutWith([caster({}), caster({})], '5.2.1'));
    expect(materials(goods)).toEqual({
      'material/scrying-focus/1000': 1,
      'material/ivory-strip/50': 4,
      'material/jade-dust': 25,
    });
  });
});

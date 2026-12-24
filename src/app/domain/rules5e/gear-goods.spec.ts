import { ARMOURS } from '@axe/domain/rules5e/gear-armour';
import {
  allOf,
  countOf,
  goodOf,
  type Goods,
  goodsOf,
  isPack,
  unpacked,
  weightIn,
  without,
} from '@axe/domain/rules5e/gear-goods';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { describe, expect, it } from 'vitest';

/** What some goods of a book cost and weigh, one after another. */
function sheetOf(edition: (typeof RULES_EDITIONS)[number], ...ids: string[]): (readonly [number, number] | null)[] {
  return ids.map((id) => {
    const good = goodOf(id, edition);
    return good ? [good.cost, good.weight] : null;
  });
}

describe('what the books sell', () => {
  it('costs and weighs what its book says, in copper pieces and pounds', () => {
    expect(sheetOf('5.1', 'acid', 'torch', 'spyglass', 'iron-spikes', 'splint', 'dice-set')).toEqual([
      [2500, 1],
      [1, 1],
      [100000, 1],
      [100, 5],
      [20000, 60],
      [10, 0],
    ]);
    expect(sheetOf('5.2.1', 'rope', 'net', 'map', 'spiders-sting')).toEqual([
      [100, 5],
      [100, 3],
      [100, 0],
      [20000, 0],
    ]);
    expect(goodOf('rope', '5.1')?.weight).toBe(10);
  });

  it('is not in the book that does not have it', () => {
    expect(sheetOf('5.2.1', 'piton', 'hammer', 'silk-rope', 'drow-poison')).toEqual([null, null, null, null]);
    expect(sheetOf('5.1', 'net', 'map', 'string', 'spiders-sting')).toEqual([null, null, null, null]);
  });

  it('has all the armours there are in both books', () => {
    for (const edition of RULES_EDITIONS)
      for (const id of [...Object.keys(ARMOURS), 'shield']) expect(goodOf(id, edition)?.sort).toBe('armour');
  });

  it('has fourteen poisons and the basic one in each book', () => {
    for (const edition of RULES_EDITIONS)
      expect(goodsOf(edition).filter(({ sort }) => sort === 'poison')).toHaveLength(15);
  });

  it('sells nothing that only comes in packs, or that nobody sells', () => {
    for (const edition of RULES_EDITIONS) {
      const ids = goodsOf(edition).map(({ id }) => id);
      expect(ids).not.toContain('incense');
      expect(ids).not.toContain('eyebright');
      expect(ids).toContain('scholars-pack');
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('has packs of goods its book knows, that weigh as much as those do', () => {
    for (const edition of RULES_EDITIONS) {
      for (const { id, weight } of goodsOf(edition).filter((one) => isPack(one.id))) {
        const goods = unpacked(id, edition);
        const each = Object.entries(goods).map(([one, count]) => {
          expect(goodOf(one, edition), `${one} of ${id}`).toBeDefined();
          return weightIn(goodOf(one, edition), count);
        });
        expect(weight, id).toBeCloseTo(each.reduce((sum, one) => sum + one, 0));
        expect(Object.keys(goods).length).toBeGreaterThan(3);
      }
    }
    expect(goodOf('dungeoneers-pack', '5.2.1')?.weight).toBeCloseTo(5 + 2 + 5 + 2 + 20 + 5 + 1 + 10 + 5);
  });
});

describe('goods somebody has', () => {
  it('come out of a pack, by the use and by the piece', () => {
    expect(unpacked('burglars-pack', '5.1', 2)).toMatchObject({ piton: 20, crowbar: 2, candle: 10 });
    expect(unpacked('healers-kit', '5.2.1', 2)).toEqual({ 'healers-kit': 20 });
    expect(unpacked('iron-spikes', '5.2.1')).toEqual({ 'iron-spikes': 10 });
    expect(unpacked('rope', '5.1', 3)).toEqual({ rope: 3 });
  });

  it('weigh as much till the last use of them, and by the piece out of a bundle', () => {
    const kit = goodOf('healers-kit', '5.1');
    expect([weightIn(kit, 20), weightIn(kit, 11), weightIn(kit, 10), weightIn(kit, 1)]).toEqual([6, 6, 3, 3]);
    expect(weightIn(goodOf('iron-spikes', '5.1'), 4)).toBe(2);
    expect(weightIn(undefined, 4)).toBe(0);
  });

  it('are put together and taken out of one another', () => {
    const goods: Goods = allOf({ rope: 1, oil: 2 }, undefined, { oil: 3, acid: 0 });
    expect(goods).toEqual({ rope: 1, oil: 5 });
    expect(without(goods, 'oil', 2)).toEqual({ rope: 1, oil: 3 });
    expect(without(goods, 'rope')).toEqual({ oil: 5 });
    expect(without(goods, 'rope', 2)).toBeUndefined();
    expect([countOf(goods, 'oil'), countOf(goods, 'net'), countOf(undefined, 'oil')]).toEqual([5, 0, 0]);
  });
});

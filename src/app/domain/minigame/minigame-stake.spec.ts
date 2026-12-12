import {
  DataElement,
  DataElementAttribute,
  DataElementFieldType,
  DataElementType,
} from '@axe/domain/data/data-element';
import {
  clampStake,
  POINTS_STAKE,
  readStakeFields,
  stakeableItemOf,
  stakeableItemsOf,
  stakeAfter,
  stakeFields,
} from '@axe/domain/minigame/minigame-stake';

function resource(name: string, max: number, current: number | string): DataElement {
  return DataElement.create(name, max, { type: DataElementType.NUMBER_RESOURCE, currentValue: String(current) });
}

describe('what a bet may be staked out of', () => {
  it('stakes a resource by the amount left, under its maximum', () => {
    const hp = resource('HP', 20, 12);

    expect(stakeableItemOf(hp)).toEqual({ element: hp, value: 12, upperBound: 20 });
  });

  it('stakes a plain number by its number, with no bound', () => {
    const gold = DataElement.create('所持金', '120');

    expect(stakeableItemOf(gold)).toEqual({ element: gold, value: 120, upperBound: null });
  });

  it('stakes no words, no part number and no worked-out field', () => {
    const words = DataElement.create('職業', '戦士');
    const part = DataElement.create('重さ', '1.5');
    const worked = DataElement.create('合計', '12', { [DataElementAttribute.FIELD_TYPE]: DataElementFieldType.CALC });
    const half = resource('MP', 10, '3.5');

    expect(stakeableItemOf(words)).toBeNull();
    expect(stakeableItemOf(part)).toBeNull();
    expect(stakeableItemOf(worked)).toBeNull();
    expect(stakeableItemOf(half)).toBeNull();
  });

  it('finds every stake on a sheet in the order it shows them, and no group', () => {
    const detail = DataElement.create('detail', '');
    const resources = DataElement.create('リソース', '');
    const hp = resource('HP', 20, 12);
    const notes = DataElement.create('メモ', '');
    const gold = DataElement.create('所持金', '120');
    const name = DataElement.create('通り名', '片目');
    detail.appendChild(resources);
    resources.appendChild(hp);
    detail.appendChild(notes);
    notes.appendChild(gold);
    notes.appendChild(name);

    expect(stakeableItemsOf(detail).map((item) => item.element.name)).toEqual(['HP', '所持金']);
    expect(stakeableItemsOf(null)).toEqual([]);
  });

  it('stakes none of the numbers a sheet keeps of the piece itself', () => {
    const detail = DataElement.create('detail', '');
    const portrait = DataElement.create('立ち絵位置', '');
    const picture = DataElement.create('コマ画像', '');
    const pos = resource('POS', 11, 0);
    const icon = resource('ICON', 3, 1);
    detail.appendChild(portrait);
    portrait.appendChild(pos);
    detail.appendChild(picture);
    picture.appendChild(icon);

    expect(stakeableItemsOf(detail)).toEqual([]);
  });
});

describe('the amount a stake comes to', () => {
  describe('stakeAfter()', () => {
    it('raises or lowers the value by the payout', () => {
      expect(stakeAfter(120, -50)).toBe(70);
      expect(stakeAfter(120, 50)).toBe(170);
    });

    it('never takes the value below nothing', () => {
      expect(stakeAfter(30, -50)).toBe(0);
    });

    it('never raises it past the upper bound, nor lowers one already past it by winning', () => {
      expect(stakeAfter(18, 10, 20)).toBe(20);
      expect(stakeAfter(25, 10, 20)).toBe(25);
      expect(stakeAfter(25, -10, 20)).toBe(15);
    });
  });

  describe('clampStake()', () => {
    it('keeps a whole amount up to all that is held', () => {
      expect(clampStake(200, 1000)).toBe(200);
      expect(clampStake(1500, 1000)).toBe(1000);
      expect(clampStake(12.7, 1000)).toBe(12);
    });

    it('stakes nothing where nothing is held or the amount is no amount', () => {
      expect(clampStake(10, 0)).toBe(0);
      expect(clampStake(-5, 100)).toBe(0);
      expect(clampStake(Number.NaN, 100)).toBe(0);
    });
  });
});

describe('what a bet records of its stake', () => {
  it('reads back what it wrote, for the points and for a character’s number alike', () => {
    const item = { kind: 'item', character: 'c1', item: 'e1' } as const;

    expect(readStakeFields(stakeFields(item))).toEqual(item);
    expect(readStakeFields(stakeFields(POINTS_STAKE))).toEqual(POINTS_STAKE);
    expect(stakeFields(POINTS_STAKE)).toEqual({});
  });

  it('reads the points where the character or the item is not named', () => {
    expect(readStakeFields({ c: 'c1' })).toEqual(POINTS_STAKE);
    expect(readStakeFields({ c: 'c1', e: 3 })).toEqual(POINTS_STAKE);
    expect(readStakeFields({ c: '', e: 'e1' })).toEqual(POINTS_STAKE);
  });
});

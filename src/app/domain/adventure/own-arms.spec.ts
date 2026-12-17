import { armsInLines, damageDiceOf, ownArmOf } from '@axe/domain/adventure/own-arms';
import { describe, expect, it } from 'vitest';

describe('attacks of a character of somebody’s own', () => {
  it('reads damage as dice of each kind, the first with what is added, and nothing for what is no damage', () => {
    expect(damageDiceOf('1d8+3')).toEqual(['1d8+3']);
    expect(damageDiceOf('１Ｄ８＋３')).toEqual(['1d8+3']);
    expect(damageDiceOf('1d8 + 1d6 + 2 - 1')).toEqual(['1d8+1', '1d6']);
    expect(damageDiceOf('2d6-1')).toEqual(['2d6-1']);
    expect(damageDiceOf('4')).toEqual(['4']);
    for (const text of ['', '剣', '1d8+', '-1d8', '0', '-2', '1d0', '999d6', '1d8+200', 'a'.repeat(60) + '+']) {
      expect(damageDiceOf(text), text).toBeNull();
    }
  });

  it('keeps an attack that makes sense, and puts right the numbers of one that are out of bounds', () => {
    expect(ownArmOf({ name: ' 長剣 ', bonus: 5, damage: '1D8+3', kind: 'slashing', cells: 1 })).toEqual({
      name: '長剣',
      bonus: 5,
      damage: '1d8+3',
      kind: 'slashing',
      cells: 1,
    });
    expect(ownArmOf({ name: '弓', damage: '1d6', kind: 'sharp', cells: 0, bonus: '5' })).toEqual({
      name: '弓',
      bonus: 0,
      damage: '1d6',
      kind: 'bludgeoning',
      cells: 1,
    });
    for (const raw of [
      null,
      'text',
      {},
      { name: '長剣' },
      { name: '', damage: '1d8' },
      { name: '剣', damage: '強い' },
    ]) {
      expect(ownArmOf(raw)).toBeNull();
    }
  });

  const armsOf = (...lines: string[]) =>
    armsInLines(lines).map(({ name, bonus, damage, kind, cells }) => [name, bonus, damage, kind, cells]);

  it('pairs a roll to hit with the damage that goes by the same name', () => {
    expect(
      armsOf(
        '1d20+1 イニシアチブ',
        '1d20+5 長剣',
        '1d8+3 長剣 斬撃',
        '1d20+4 ショートボウ',
        '1d6+2 ショートボウ 刺突',
        '1d20+5 運動',
        '1d20+3 筋力セーヴ'
      )
    ).toEqual([
      ['長剣', 5, '1d8+3', 'slashing', 1],
      ['ショートボウ', 4, '1d6+2', 'piercing', 16],
    ]);
  });

  it('pairs them where all the rolls to hit come first', () => {
    expect(armsOf('1d20+5 長剣', '1d20+4 手斧', '1d8+3 長剣', '1d6+3 手斧')).toEqual([
      ['長剣', 5, '1d8+3', 'slashing', 1],
      ['手斧', 4, '1d6+3', 'slashing', 1],
    ]);
  });

  it('reads the ways people write such lines', () => {
    const five = [['ロングソード', 5, '1d8+3', 'slashing', 1]];
    expect(armsOf('1D20+2+3>=15 【ロングソード】命中判定', '1D8+3 【ロングソード】ダメージ')).toEqual(five);
    expect(armsOf('AT+5>= ロングソード', '1d8+3 ロングソードのダメージ')).toEqual(five);
    expect(armsOf('１ｄ２０＋５　ロングソード', '１ｄ８＋３　斬撃ダメージ')).toEqual(five);
    expect(armsOf('S1d20+5 ロングソード 攻撃', '', '1d8+3 ダメージロール')).toEqual(five);
    expect(armsOf('d20+7 Longbow to hit', '1d8+4 Longbow damage piercing')).toEqual([
      ['Longbow', 7, '1d8+4', 'piercing', 16],
    ]);
    expect(armsOf('1d20+4 ショートボウの命中', '1d6+2 ショートボウの刺突ダメージ')).toEqual([
      ['ショートボウ', 4, '1d6+2', 'piercing', 16],
    ]);
    expect(armsOf('1d20+5 命中', '2d6+3 火ダメージ')).toEqual([['命中', 5, '2d6+3', 'fire', 1]]);
  });

  it('takes no damage for an attack that is of something else', () => {
    expect(armsOf('1d20+5 長剣', '2d4+2 回復の薬')).toEqual([]);
    expect(armsOf('1d20+5 運動', 'こんにちは', '1d8+3 ダメージ')).toEqual([]);
    expect(armsOf('1d20+5+1d4 祝福つきの長剣', '1d8+3 長剣')).toEqual([]);
    expect(armsOf('3d6 長剣', '1d100<=50 長剣')).toEqual([]);
  });
});

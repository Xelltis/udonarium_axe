import { createEmptyImportedCharacter } from '@axe/domain/character/import/imported-character';
import { SheetLayout, SheetReading } from '@axe/domain/character/import/sheet-layout';
import { dice, each, plain, plus, putNumbers, SheetNumbers, things } from '@axe/domain/character/import/sheet-numbers';

const LAYOUT: SheetLayout = [
  { title: '能力値', grid: { HP: ['合計', 'HP'], NP1: ['合計', '体力'], NP2: ['合計', '敏捷'] } },
  { title: '武器', list: { 'arms_name[]': '名称', 'arms_hit[]': '命中' } },
];

const NUMBERS: SheetNumbers = {
  spent: { HP: 'HP', 燃料: ['fuel', 'fuelMax'] },
  values: { 体力: 'NP1', 敏捷: 'NP2' },
  some: { 魔力: 'magic' },
  rolls: [
    plain('', '2d6 【判定】'),
    each('能力値', ['体力', '敏捷', '魔力'], (name) => `2d6+{${name}} 【${name}】`),
    things('武器', 'arms_name[]', ({ name, at }) => [
      plus('2d6', at('arms_hit[]')) && `${plus('2d6', at('arms_hit[]'))} 【${name}】`,
    ]),
  ],
};

function numbered(data: Record<string, unknown>) {
  const character = createEmptyImportedCharacter('charasheet');
  const taken = putNumbers(character, new SheetReading(data, LAYOUT), NUMBERS);
  return { character, taken };
}

describe('putNumbers', () => {
  it('puts what is spent, the values and the palette of a system on a character', () => {
    const { character, taken } = numbered({
      HP: '30',
      fuel: '3',
      fuelMax: '８',
      NP1: '５',
      arms_name: ['剣\n{大}', '盾'],
      arms_hit: ['-2', ''],
    });

    expect(character.statuses).toEqual([
      { label: 'HP', value: 30, max: 30 },
      { label: '燃料', value: 3, max: 8 },
    ]);
    expect(character.params).toEqual([{ label: '体力', value: '5' }]);
    expect(character.commands).toBe('2d6 【判定】\n◆能力値\n2d6+{体力} 【体力】\n◆武器\n2d6-2 【剣 ｛大｝】');
    expect([...taken]).toEqual(['HP', 'fuel', 'fuelMax', 'NP1', 'magic']);
  });

  it('leaves off what only some have where it is nought, and keeps every other nought', () => {
    const { character } = numbered({ NP1: '0', magic: '0' });

    expect(character.params).toEqual([{ label: '体力', value: '0' }]);
    expect(character.commands).not.toContain('魔力');
  });
});

describe('the rolls of a sheet', () => {
  it('adds a number to a roll, and says nothing where there is none', () => {
    expect(['+3', '-1', '0', '', '？', '2d6'].map((bonus) => plus('2d6', bonus))).toEqual([
      '2d6+3',
      '2d6-1',
      '2d6+0',
      '',
      '',
      '',
    ]);
  });

  it('reads dice as a sheet writes them, and nothing else', () => {
    expect(['5d+24', 'ｄ5+17', '71+2D', '1d6', '-', '7'].map(dice)).toEqual(['5d+24', '1d5+17', '', '1d6', '', '']);
  });
});

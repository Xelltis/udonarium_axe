import { parseCharasheetCharacterForSystem } from '@axe/domain/character/import/system-profiles/charasheet-profiles';
import { loadSheetLayouts } from '@axe/domain/character/import/system-profiles/sheet-layouts';

describe('parseCharasheetCharacterForSystem', () => {
  beforeAll(() => loadSheetLayouts());

  it('hands one edition to its own profile', () => {
    const result = parseCharasheetCharacterForSystem({
      pc_name: 'X',
      game: 'coc',
      NA1: 11,
      SAN_Max: 99,
      TBAD: ['34'],
      TBAP: ['74'],
    })!;
    expect(result.dicebot).toBe('Cthulhu');
    expect(result.sections.some((section) => section.label === '技能')).toBe(true);
  });

  it('hands the later one to its own', () => {
    const result = parseCharasheetCharacterForSystem({
      pc_name: 'X',
      game: 'coc7',
      NA1: 60,
      SAN_Max: 99,
      SKAN: ['目星'],
      SKAP: ['50'],
      SKTP: ['1'],
    })!;
    expect(result.dicebot).toBe('Cthulhu7th');
    expect(result.params).toContainEqual({ label: 'STR', value: '60' });
    expect(result.sections.some((section) => section.label === '技能')).toBe(true);
  });

  it('hands one more system to its own', () => {
    const result = parseCharasheetCharacterForSystem({ pc_name: 'X', game: 'kmgkr', NB1: '3', S1: '2' })!;
    expect(result.dicebot).toBe('Kamigakari');
    expect(result.params).toEqual([{ label: '体力', value: '3' }]);
  });

  it('reads an unsupported system through the general path and names no dice bot', () => {
    const result = parseCharasheetCharacterForSystem({ pc_name: 'X', game: 'arianrhod', skillName: ['剣'] })!;
    expect(result.dicebot).toBe('');
  });

  it('reads the totals of a system, and lays out what went into them as its page does', () => {
    const result = parseCharasheetCharacterForSystem({
      pc_name: 'X',
      game: 'dx3',
      S1: '1',
      SS1: '2',
      NP1: '3',
      NP5: '28',
    })!;
    expect(result.params).toContainEqual({ label: '肉体', value: '3' });
    expect(result.statuses).toContainEqual({ label: 'HP', value: 28, max: 28 });
    expect(result.commands).toContain('{肉体}DX 【肉体】');
    const workings = result.sections.find((section) => section.label === '能力値・HPの内訳')!;
    expect(workings.groups.map((group) => group.fields.map((field) => [field.label, field.value]))).toEqual([
      [['肉体', 1]],
      [['肉体', 2]],
    ]);
  });

  it.each([
    ['gracre', { NB1: '24', NB6: '2' }, { 筋力: '24', 共感: '2' }],
    ['swordworld', { NB3: '4', NB4: '3' }, { 知力B: '4', 筋力B: '3' }],
    ['mk', { NC5: '14', NP1: '3', NP6: '6' }, { 才覚: '3', 器: '6' }],
    ['nw3', { S1: '5', NP1: '9' }, { 筋力: '9' }],
    ['parabla', { S1: '11', NP1: '3', NB1: '14' }, { 肉体: '3', '肉体(悪魔化)': '14' }],
    ['ryutama', { S3: '4', NP3: '8' }, { 知力: '8' }],
  ])('reads the abilities of %s from what its page adds them up to', (game, sheet, expected) => {
    const result = parseCharasheetCharacterForSystem({ pc_name: 'X', game, ...sheet })!;
    expect(Object.fromEntries(result.params.map(({ label, value }) => [label, value]))).toEqual(expected);
  });

  it('keeps everything the profile of a system does not speak for, under the words of the page', () => {
    const result = parseCharasheetCharacterForSystem({
      pc_name: 'X',
      game: 'coc',
      NA1: '11',
      V_NA1: '3',
      is_disp_status: '1',
      age: '24',
    })!;
    const fields = result.sections.flatMap((section) => section.groups.flatMap((group) => group.fields));
    expect(fields).toContainEqual({ label: '年齢', value: 24, kind: 'number' });
    expect(fields.some(({ label }) => /^[A-Za-z]+_/.test(label))).toBe(false);
  });

  it('still names the right dice bot there for a system the library carries', () => {
    const result = parseCharasheetCharacterForSystem({ pc_name: 'X', game: 'gobusla', effect_name: ['x'] })!;
    expect(result.dicebot).toBe('GoblinSlayer');
  });

  it('returns nothing for anything but an archive character', () => {
    expect(parseCharasheetCharacterForSystem({ kind: 'character' })).toBeNull();
  });
});

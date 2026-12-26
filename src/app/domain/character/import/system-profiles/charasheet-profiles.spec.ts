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

  it('says what was picked among the buttons of a form, and nothing of those that only work its page', () => {
    const fieldsOf = (sheet: Record<string, unknown>) =>
      parseCharasheetCharacterForSystem({ pc_name: 'X', ...sheet })!.sections.flatMap(({ groups }) =>
        groups.flatMap(({ fields }) => fields.map(({ label, value }) => [label, value]))
      );

    expect(fieldsOf({ game: 'ryutama', plus_weapon: '5' })).toContainEqual(['[武の嗜み]対象武器', '弓']);
    expect(fieldsOf({ game: 'ryutama', plus_weapon: '7' })).toEqual([]);
    expect(fieldsOf({ game: 'nechro', VS_S1: 'on', VS_P1: 'on', BN1: 'on' })).toEqual([]);
  });

  it('leaves the encroachment of Double Cross to go up from where the sheet has it', () => {
    const { statuses } = parseCharasheetCharacterForSystem({ pc_name: 'X', game: 'dx3', NP5: '28', NP6: '35' })!;
    expect(statuses.filter(({ rises }) => rises).map(({ label }) => label)).toEqual(['侵蝕率']);
  });

  it('lists the feats a class brings by itself from the level they come at, whatever the form holds of the rest', () => {
    const feats = (levels: Record<string, string>) =>
      parseCharasheetCharacterForSystem({
        pc_name: 'X',
        game: 'swordworld2',
        ...Object.fromEntries(
          ['fig1', 'grp1', 'figgrp', 'magicmaster', 'scout1', 'scout2', 'sage5'].flatMap((ending) => [
            [`ST_name_${ending}`, ending],
            [`ST_id_${ending}`, '72'],
            [`ST_kouka_${ending}`, `効果${ending}`],
          ])
        ),
        ...levels,
      })!
        .sections.filter(({ label }) => label.startsWith('戦闘特技'))
        .flatMap(({ groups }) => groups.map(({ label }) => label));

    expect(feats({ V_GLv1: '0', V_GLv10: '4' })).toEqual([]);
    expect(feats({ V_GLv10: '7', V_GLv2: '1' })).toEqual(['追加攻撃', 'トレジャーハント', 'ファストアクション']);
    expect(feats({ V_GLv1: '13', V_GLv24: '11' })).toEqual(['タフネス', 'バトルマスター', 'ルーンマスター']);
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

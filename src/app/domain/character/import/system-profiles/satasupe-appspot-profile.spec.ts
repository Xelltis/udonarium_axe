import { ImportedCharacter, ImportedSection } from '@axe/domain/character/import/imported-character';
import { ImportedCharacterFactory } from '@axe/domain/character/import/imported-character-factory';
import { parseAppspotCharacterForSystem } from '@axe/domain/character/import/system-profiles/appspot-profiles';
import { loadLabelMaps } from '@axe/domain/character/import/system-profiles/label-maps';
import {
  buildSatasupeAppspotCharacter,
  isSatasupeAppspotCharacter,
} from '@axe/domain/character/import/system-profiles/satasupe-appspot-profile';

describe('buildSatasupeAppspotCharacter', () => {
  beforeAll(() => loadLabelMaps());

  // a made-up sheet in the shape the warehouse keeps for that system
  const sheet = {
    base: {
      name: '架空 太郎',
      nameKana: 'かくう たろう',
      player: 'テストPL',
      homeland: '架空市',
      sex: '男',
      age: '20',
      style: '普通',
      team: 'テスト団',
      surface: '学生',
      alliance: '',
      hierarchy: null,
      likes: '猫',
      dislikes: '雨',
      favorites: '優しい人',
      movie: '架空映画',
      langueges: '日本語',
      abl: {
        crime: { value: '3' },
        life: { value: '２' },
        love: { value: '1' },
        culture: { value: '4 ' },
        combat: { value: '2' },
      },
      gift: { body: { value: '5' }, mind: { value: '3' } },
      power: { initiative: '6', attack: '3', destroy: '4', total: { value: '13' } },
      emotion: '7',
      exp: '12',
      memo: '架空のメモ',
    },
    hobby: { totalbase: '3', 1: '1', 2: null },
    learned: [
      { id: '', judge: null },
      { id: 'hobby.2_3', judge: '7' },
      { id: 'hobby.5_1', judge: null },
    ],
    cond: {
      body: { value: '2' },
      mental: { value: null },
      wallet: { value: '１' },
      trauma: { value: '1' },
      addiction: { value: 'タバコ' },
      prisoner: { value: '架空の人' },
      san: { value: '0' },
      cthulhu: { value: null },
    },
    home: { place: '架空区のアパート', comfortable: '3', security: '1' },
    weapons: [
      { name: '架空の拳銃', hit: '7', notes: '必殺12', place: '' },
      { name: null, hit: null, notes: null, place: null },
    ],
    outfits: [{ name: '携帯電話', place: 'アジト' }],
    vehicles: [{ name: '原付' }],
    karma: [{ name: '架空のカルマ' }],
    outfitstotal: { limit: '5', maintenance: '2' },
    history: [{ memo: '初回' }],
    outline: '概要の文',
    extra: '別の値',
  };

  function findSection(sections: ImportedSection[], label: string): ImportedSection | undefined {
    return sections.find((section) => section.label === label);
  }

  function findGroupFields(section: ImportedSection | undefined, groupLabel: string) {
    return section?.groups.find((group) => group.label === groupLabel)?.fields ?? [];
  }

  function everyLabel(character: ImportedCharacter): string[] {
    return [
      ...character.params.map((param) => param.label),
      ...character.statuses.map((status) => status.label),
      ...character.sections.flatMap((section) =>
        section.groups.flatMap((group) => [group.label, ...group.fields.map((field) => field.label)])
      ),
    ];
  }

  it('recognises the system by the objects only it keeps, bare or wrapped', () => {
    expect(isSatasupeAppspotCharacter(sheet)).toBe(true);
    expect(isSatasupeAppspotCharacter({ data: sheet })).toBe(true);
    expect(isSatasupeAppspotCharacter({ base: { name: 'X' }, baseAbility: { body: { total: '5' } } })).toBe(false);
    expect(isSatasupeAppspotCharacter({ base: { name: 'X', gift: {} } })).toBe(false);
  });

  it('takes the name and the dice bot', () => {
    const result = buildSatasupeAppspotCharacter(sheet)!;
    expect(result.sourceFormat).toBe('appspot');
    expect(result.name).toBe('架空 太郎');
    expect(result.dicebot).toBe('Satasupe');
  });

  it('takes the abilities, the karma value and the equipment limit as parameters, full-width digits read as numbers', () => {
    const result = buildSatasupeAppspotCharacter(sheet)!;
    expect(result.params).toEqual([
      { label: '犯罪', value: '3' },
      { label: '生活', value: '2' },
      { label: '恋愛', value: '1' },
      { label: '教養', value: '4' },
      { label: '戦闘', value: '2' },
      { label: '肉体', value: '5' },
      { label: '精神', value: '3' },
      { label: '反応力', value: '6' },
      { label: '攻撃力', value: '3' },
      { label: '破壊力', value: '4' },
      { label: '戦闘力', value: '13' },
      { label: '性業値', value: '7' },
      { label: '装備限界', value: '5' },
    ]);
  });

  it('keeps the marks against body, mind and wallet as counts of marks rather than as what is left', () => {
    const result = buildSatasupeAppspotCharacter(sheet)!;
    expect(result.statuses).toEqual([]);
    expect(findGroupFields(findSection(result.sections, '状態'), '基本')).toEqual([
      { label: '肉体点の印の数', value: 2, kind: 'number' },
      { label: 'サイフの印の数', value: 1, kind: 'number' },
      { label: 'トラウマ', value: 1, kind: 'number' },
      { label: '中毒', value: 'タバコ', kind: 'text' },
      { label: 'トリコ', value: '架空の人', kind: 'text' },
      { label: 'SAN', value: 0, kind: 'number' },
    ]);
  });

  it('takes the hideout', () => {
    const result = buildSatasupeAppspotCharacter(sheet)!;
    expect(findGroupFields(findSection(result.sections, 'アジト'), '基本')).toEqual([
      { label: '場所', value: '架空区のアパート', kind: 'text' },
      { label: '快適度', value: 3, kind: 'number' },
      { label: 'セキュリティ', value: 1, kind: 'number' },
    ]);
  });

  it('names the profile fields in full rather than by the headings generated for the form', () => {
    const result = parseAppspotCharacterForSystem(sheet, 'satasupe')!;
    const profile = findGroupFields(findSection(result.sections, 'プロフィール'), '基本');
    expect(profile).toContainEqual({ label: 'カナ', value: 'かくう たろう', kind: 'text' });
    expect(profile).toContainEqual({ label: '好きなもの', value: '猫', kind: 'text' });
    expect(profile).toContainEqual({ label: '嫌いなもの', value: '雨', kind: 'text' });
    expect(profile).toContainEqual({ label: '言語', value: '日本語', kind: 'text' });
    expect(profile).toContainEqual({ label: 'メモ', value: '架空のメモ', kind: 'text' });

    const labels = everyLabel(result);
    expect(labels).not.toContain('経験値');
    expect(labels).not.toContain('6.風俗系');
    expect(labels).not.toContain('肉体点BP');
    expect(labels.filter((label) => label === 'トリコ')).toHaveLength(1);
  });

  it('lays out the tables under their names, with the columns whose meaning is known named', () => {
    const result = buildSatasupeAppspotCharacter(sheet)!;
    const weapons = findSection(result.sections, '武器')!;
    expect(weapons.groups.map((group) => group.label)).toEqual(['架空の拳銃']);
    expect(findGroupFields(weapons, '架空の拳銃')).toContainEqual({ label: '特殊機能', value: '必殺12', kind: 'text' });
    expect(findGroupFields(findSection(result.sections, '一般装備'), '携帯電話')).toContainEqual({
      label: '保管',
      value: 'アジト',
      kind: 'text',
    });
    expect(findSection(result.sections, '乗物')!.groups.map((group) => group.label)).toEqual(['原付']);
    expect(findSection(result.sections, 'カルマ')!.groups.map((group) => group.label)).toEqual(['架空のカルマ']);
  });

  it('lists the hobbies as the sheet writes them, passing over the empty first row', () => {
    const result = buildSatasupeAppspotCharacter(sheet)!;
    const hobbies = findSection(result.sections, '趣味')!;
    expect(hobbies.groups.map((group) => group.fields)).toEqual([
      [
        { label: '趣味', value: 'hobby.2_3', kind: 'text' },
        { label: '判定値', value: 7, kind: 'number' },
      ],
      [{ label: '趣味', value: 'hobby.5_1', kind: 'text' }],
    ]);
  });

  it('keeps everything it does not read itself under the keys of the sheet', () => {
    const result = buildSatasupeAppspotCharacter(sheet)!;
    expect(findGroupFields(findSection(result.sections, 'プロフィール'), '基本')).toContainEqual({
      label: 'exp',
      value: 12,
      kind: 'number',
    });
    expect(findGroupFields(findSection(result.sections, 'hobby'), '基本')).toEqual([
      { label: '1', value: 1, kind: 'number' },
      { label: 'totalbase', value: 3, kind: 'number' },
    ]);
    expect(findGroupFields(findSection(result.sections, '武器'), '架空の拳銃')).toContainEqual({
      label: 'hit',
      value: 7,
      kind: 'number',
    });
    expect(findGroupFields(findSection(result.sections, 'outfitstotal'), '基本')).toEqual([
      { label: '維持合計', value: 2, kind: 'number' },
    ]);
    expect(findSection(result.sections, 'history')!.groups[0].fields).toEqual([
      { label: 'memo', value: '初回', kind: 'text' },
    ]);
    expect(findSection(result.sections, '設定')).toBeDefined();
    expect(findSection(result.sections, 'extra')).toBeDefined();
  });

  it('reads nothing twice, leaving no section for what it took in full', () => {
    const result = buildSatasupeAppspotCharacter(sheet)!;
    expect(findSection(result.sections, 'cond')).toBeUndefined();
    expect(findSection(result.sections, 'home')).toBeUndefined();
    const labels = everyLabel(result);
    expect(labels).not.toContain('value');
    expect(labels).not.toContain('limit');
  });

  it('builds a roll of as many dice as each environment and talent value, and the karma roll', () => {
    const result = buildSatasupeAppspotCharacter(sheet)!;
    expect(result.commands.split('\n')).toEqual([
      '◆能力値',
      '{犯罪}R>=5 【犯罪判定】',
      '{生活}R>=5 【生活判定】',
      '{恋愛}R>=5 【恋愛判定】',
      '{教養}R>=5 【教養判定】',
      '{戦闘}R>=5 【戦闘判定】',
      '{肉体}R>=5 【肉体判定】',
      '{精神}R>=5 【精神判定】',
      'SR{性業値} 【性業値判定】',
    ]);
  });

  it('resolves every reference in the palette to one field of the piece', () => {
    const character = ImportedCharacterFactory.create(parseAppspotCharacterForSystem(sheet, 'satasupe')!, '');
    const palette = character.chatPalette!;
    const detail = character.detailDataElement!;

    expect(palette.dicebot).toBe('Satasupe');
    expect(palette.paletteIndex.map((index) => index.name)).toEqual(['能力値']);
    const lines = palette.getPalette().filter((line) => line.includes('{'));
    expect(lines.map((line) => palette.evaluate(line, detail))).toEqual([
      '3R>=5 【犯罪判定】',
      '2R>=5 【生活判定】',
      '1R>=5 【恋愛判定】',
      '4R>=5 【教養判定】',
      '2R>=5 【戦闘判定】',
      '5R>=5 【肉体判定】',
      '3R>=5 【精神判定】',
      'SR7 【性業値判定】',
    ]);
  });

  it('reads a sheet missing most of its fields without failing', () => {
    const result = buildSatasupeAppspotCharacter({ base: { name: '空', gift: {} }, cond: { wallet: {} } })!;
    expect(result.name).toBe('空');
    expect(result.params).toEqual([]);
    expect(result.sections).toEqual([]);
    expect(result.commands).toBe('');
    expect(ImportedCharacterFactory.create(result, '').chatPalette!.dicebot).toBe('Satasupe');
  });

  it('leaves data of another shape under that slug to the general reading, with the dice bot', () => {
    const result = parseAppspotCharacterForSystem(
      { base: { name: '別物' }, baseAbility: { body: { total: '5' } } },
      'satasupe'
    )!;
    expect(result.dicebot).toBe('Satasupe');
    expect(result.params).toContainEqual({ label: 'body', value: '5' });
  });
});

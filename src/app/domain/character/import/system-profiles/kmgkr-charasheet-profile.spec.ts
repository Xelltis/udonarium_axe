import { ImportedCharacter, ImportedSection } from '@axe/domain/character/import/imported-character';
import { ImportedCharacterFactory } from '@axe/domain/character/import/imported-character-factory';
import { parseCharasheetCharacterForSystem } from '@axe/domain/character/import/system-profiles/charasheet-profiles';
import {
  buildKmgkrCharasheetCharacter,
  isKmgkrCharasheetCharacter,
} from '@axe/domain/character/import/system-profiles/kmgkr-charasheet-profile';
import { loadLabelMaps } from '@axe/domain/character/import/system-profiles/label-maps';

describe('buildKmgkrCharasheetCharacter', () => {
  beforeAll(() => loadLabelMaps());

  // a made-up sheet in the shape the archive keeps for that system
  const sheet = {
    pc_name: '架空 花子',
    game: 'kmgkr',
    color: '#aa3366',
    url: 'https://example.com/sheet/1',
    base64Image: 'AAAA',
    pc_making_environ: '作成のメモ',
    Level: '2',
    manual_shuzoku: '人間',
    shuzoku_type_id: '1',
    main_class: '架空称号',
    main_class_type_id: '1',
    support_class: '補助称号',
    sub_class_type_id: '0',
    omote_face: '学生',
    shuzoku: '架空機関',
    sex: '女',
    age: '17',
    shutuji_name: '架空の経緯',
    kyougu_name: '右手',
    shape_name: '円',
    unmei_name: '架空の目的',
    money: '-200',
    pc_making_memo: 'その他のメモ',
    // the inner parts that the headings generated for this system name after the abilities too
    S1: '3',
    BP1: '1',
    r_BP: '2',
    SA1: '1',
    JB1: '0',
    EQ1: '0',
    SK1: '0',
    TM1: '0',
    NS1: '4',
    NK1: '6',
    NK2: '5',
    NK3: '4',
    NK4: '3',
    NK5: '2',
    NK6: '9',
    NB1: '3',
    NB2: '2',
    NB3: '２',
    NB4: '1',
    NB5: '1',
    NP1: '7',
    NP2: '6',
    NP3: '5',
    NP4: '6',
    NP5: '4',
    NP6: '3',
    NP7: '2',
    NP8: '8',
    NP9: '30',
    kaihi: '8',
    act: '9',
    ido: '4',
    zenryoku_ido: '12',
    def: '2',
    mdef: '1',
    arms_total_hit: '9',
    arms_total_damage: '5',
    arms_name: ['架空の刀', '架空の盾', '', '架空の\n杖'],
    arms_is_equip: ['1', '0', '', '１'],
    arms_yoho: ['1', '', '', '0'],
    arms_cate: ['1', '8', '', '7'],
    arms_range: ['至近', '', '', '10m'],
    arms_target: ['単体', '', '', '単体'],
    arms_resist: ['', '', '', '半減'],
    arms_hit: ['9', '', '', '８'],
    arms_damage: ['5', '', '', '3'],
    arms_memo: ['', '受け', '', ''],
    arms_price: ['100', '50', '', '30'],
    skill_name: ['架空の一撃', ''],
    skill_timing: ['メジャー', ''],
    skill_range: ['至近', ''],
    skill_taisho: ['単体', ''],
    skill_cost: ['霊力1', ''],
    skill_limit: ['', ''],
    skill_memo: ['架空の効果', ''],
    skill_shozoku: ['架空称号', ''],
    item_name: ['架空の薬'],
    item_num: ['2'],
    item_memo: ['架空の備考'],
    item_tanka: ['10'],
    cone_name: ['架空の友人'],
    cone_kankei: ['友人'],
    pc_tags: '架空のタグ',
  };

  function findSection(sections: ImportedSection[], label: string): ImportedSection | undefined {
    return sections.find((section) => section.label === label);
  }

  function findGroupFields(section: ImportedSection | undefined, groupLabel: string) {
    return section?.groups.find((group) => group.label === groupLabel)?.fields ?? [];
  }

  function fieldsOf(character: ImportedCharacter, label: string) {
    return character.sections.flatMap((section) =>
      section.groups.flatMap((group) => group.fields.filter((field) => field.label === label))
    );
  }

  it('recognises the system', () => {
    expect(isKmgkrCharasheetCharacter(sheet)).toBe(true);
    expect(isKmgkrCharasheetCharacter({ pc_name: 'X', game: 'coc' })).toBe(false);
  });

  it('takes the name, the colour, the picture, the notes, the address back and the dice bot', () => {
    const result = buildKmgkrCharasheetCharacter(sheet)!;
    expect(result.sourceFormat).toBe('charasheet');
    expect(result.name).toBe('架空 花子');
    expect(result.color).toBe('#aa3366');
    expect(result.iconUrl).toBe('data:image/png;base64,AAAA');
    expect(result.memo).toBe('作成のメモ');
    expect(result.externalUrl).toBe('https://example.com/sheet/1');
    expect(result.dicebot).toBe('Kamigakari');
  });

  it('takes the life as a resource', () => {
    const result = buildKmgkrCharasheetCharacter(sheet)!;
    expect(result.statuses).toEqual([{ label: '生命力', value: 30, max: 30 }]);
  });

  it('names the values rolled with apart from the base values, and takes the combat values the sheet totals', () => {
    const result = buildKmgkrCharasheetCharacter(sheet)!;
    expect(result.params).toEqual([
      { label: '体力', value: '3' },
      { label: '敏捷', value: '2' },
      { label: '知性', value: '２' },
      { label: '精神', value: '1' },
      { label: '幸運', value: '1' },
      { label: '体力基本値', value: '6' },
      { label: '敏捷基本値', value: '5' },
      { label: '知性基本値', value: '4' },
      { label: '精神基本値', value: '3' },
      { label: '幸運基本値', value: '2' },
      { label: '命中', value: '7' },
      { label: '回避', value: '8' },
      { label: '発動', value: '5' },
      { label: '抵抗', value: '6' },
      { label: '看破', value: '4' },
      { label: '物D', value: '3' },
      { label: '魔D', value: '2' },
      { label: '行動値', value: '9' },
      { label: '移動力', value: '4' },
      { label: '全力移動', value: '12' },
      { label: '装甲', value: '2' },
      { label: '結界', value: '1' },
      { label: '両手攻撃の命中値', value: '9' },
      { label: '両手攻撃のダメージ値', value: '5' },
    ]);
  });

  it('lays out the weapons with the choices of the creation page in its words, passing over a row with no name', () => {
    const result = buildKmgkrCharasheetCharacter(sheet)!;
    const weapons = findSection(result.sections, '武器')!;
    expect(weapons.groups.map((group) => group.label)).toEqual(['架空の刀', '架空の盾', '架空の\n杖']);
    expect(findGroupFields(weapons, '架空の刀')).toEqual([
      { label: '装備', value: '○', kind: 'text' },
      { label: '用法', value: '両手', kind: 'text' },
      { label: 'カテゴリ', value: '肉弾/剣', kind: 'text' },
      { label: '距離', value: '至近', kind: 'text' },
      { label: '対象', value: '単体', kind: 'text' },
      { label: '命中値', value: 9, kind: 'number' },
      { label: 'ダメージ値', value: 5, kind: 'number' },
      { label: 'arms_price', value: 100, kind: 'number' },
    ]);
    expect(findGroupFields(weapons, '架空の盾')).toEqual([
      { label: '用法', value: '片手', kind: 'text' },
      { label: 'カテゴリ', value: '盾', kind: 'text' },
      { label: '備考', value: '受け', kind: 'text' },
      { label: 'arms_price', value: 50, kind: 'number' },
    ]);
    expect(findGroupFields(weapons, '架空の\n杖')).toContainEqual({ label: '装備', value: '○', kind: 'text' });
    expect(findGroupFields(weapons, '架空の\n杖')).toContainEqual({ label: 'カテゴリ', value: '魔法', kind: 'text' });
    expect(findGroupFields(weapons, '架空の\n杖')).toContainEqual({ label: '抵抗時', value: '半減', kind: 'text' });
  });

  it('lays out the talents, the belongings and the connections', () => {
    const result = buildKmgkrCharasheetCharacter(sheet)!;
    const talents = findSection(result.sections, '特性とタレント')!;
    expect(talents.groups.map((group) => group.label)).toEqual(['架空の一撃']);
    expect(findGroupFields(talents, '架空の一撃')).toContainEqual({ label: 'コスト', value: '霊力1', kind: 'text' });
    expect(findGroupFields(talents, '架空の一撃')).toContainEqual({ label: '取得元', value: '架空称号', kind: 'text' });
    expect(findGroupFields(findSection(result.sections, '所持品'), '架空の薬')).toEqual([
      { label: '個数', value: 2, kind: 'number' },
      { label: '備考', value: '架空の備考', kind: 'text' },
      { label: 'item_tanka', value: 10, kind: 'number' },
    ]);
    expect(findGroupFields(findSection(result.sections, 'コネクション'), '架空の友人')).toEqual([
      { label: '関係', value: '友人', kind: 'text' },
    ]);
  });

  it('gathers the profile, with the race and the titles joined to the types the creation page keeps as numbers', () => {
    const result = buildKmgkrCharasheetCharacter(sheet)!;
    expect(findGroupFields(findSection(result.sections, 'プロフィール'), '基本')).toEqual([
      { label: 'レベル', value: 2, kind: 'number' },
      { label: '種族', value: '人間 戦士型', kind: 'text' },
      { label: 'メイン称号', value: '架空称号 タイプB', kind: 'text' },
      { label: 'サブ称号', value: '補助称号 タイプA', kind: 'text' },
      { label: '表の職業', value: '学生', kind: 'text' },
      { label: '組織', value: '架空機関', kind: 'text' },
      { label: '性別', value: '女', kind: 'text' },
      { label: '年齢', value: 17, kind: 'number' },
      { label: '経緯', value: '架空の経緯', kind: 'text' },
      { label: '霊紋の位置', value: '右手', kind: 'text' },
      { label: '霊紋の形', value: '円', kind: 'text' },
      { label: '目的', value: '架空の目的', kind: 'text' },
      { label: '所持金', value: -200, kind: 'number' },
      { label: 'その他メモ', value: 'その他のメモ', kind: 'text' },
    ]);
  });

  it('keeps everything it does not read itself under the keys of the sheet, so no name is given twice', () => {
    const result = parseCharasheetCharacterForSystem(sheet)!;
    const data = findGroupFields(findSection(result.sections, 'データ'), '基本');
    for (const key of ['S1', 'BP1', 'r_BP', 'SA1', 'NS1', 'NK6', 'NP2', 'NP8', 'pc_tags']) {
      expect(data.some((field) => field.label === key)).toBe(true);
    }
    expect(fieldsOf(result, '体力')).toEqual([]);
    expect(fieldsOf(result, '命中')).toEqual([]);
    expect(data.some((field) => ['NB1', 'NK1', 'NP1', 'kaihi', 'Level', 'money'].includes(field.label))).toBe(false);
  });

  it('builds a roll for each ability, each combat value rolled with and each weapon whose hit value reads as a number', () => {
    const result = buildKmgkrCharasheetCharacter(sheet)!;
    expect(result.commands.split('\n')).toEqual([
      '2D6 【判定】',
      '◆能力値',
      '2D6+{体力} 【体力判定】',
      '2D6+{敏捷} 【敏捷判定】',
      '2D6+{知性} 【知性判定】',
      '2D6+{精神} 【精神判定】',
      '2D6+{幸運} 【幸運判定】',
      '◆戦闘',
      '2D6+{命中} 【命中判定】',
      '2D6+{回避} 【回避判定】',
      '2D6+{発動} 【発動判定】',
      '2D6+{抵抗} 【抵抗判定】',
      '2D6+{看破} 【看破判定】',
      '◆武器',
      '2D6+9 【架空の刀】',
    ]);
  });

  it('writes a weapon named with braces or across lines into the palette on one line, reading as no reference', () => {
    const result = buildKmgkrCharasheetCharacter({
      ...sheet,
      arms_name: ['架空の{刀}\n改', '架空の盾', '', '架空の\n杖'],
    })!;

    expect(result.commands.split('\n')).toContain('2D6+9 【架空の｛刀｝ 改】');
  });

  it('resolves every reference in the palette to one field of the piece', () => {
    const character = ImportedCharacterFactory.create(parseCharasheetCharacterForSystem(sheet)!, '');
    const palette = character.chatPalette!;
    const detail = character.detailDataElement!;

    expect(palette.dicebot).toBe('Kamigakari');
    expect(palette.paletteIndex.map((index) => index.name)).toEqual(['能力値', '戦闘', '武器']);
    const lines = palette.getPalette().filter((line) => line.includes('{'));
    expect(lines.map((line) => palette.evaluate(line, detail))).toEqual([
      '2D6+3 【体力判定】',
      '2D6+2 【敏捷判定】',
      '2D6+２ 【知性判定】',
      '2D6+1 【精神判定】',
      '2D6+1 【幸運判定】',
      '2D6+7 【命中判定】',
      '2D6+8 【回避判定】',
      '2D6+5 【発動判定】',
      '2D6+6 【抵抗判定】',
      '2D6+4 【看破判定】',
    ]);
  });

  it('reads a sheet missing most of its fields without failing', () => {
    const result = buildKmgkrCharasheetCharacter({ pc_name: '空', game: 'kmgkr', arms_name: ['素手'] })!;
    expect(result.name).toBe('空');
    expect(result.statuses).toEqual([]);
    expect(result.params).toEqual([]);
    expect(result.sections.map((section) => section.label)).toEqual(['武器']);
    expect(result.commands).toBe('2D6 【判定】');
    expect(ImportedCharacterFactory.create(result, '').chatPalette!.dicebot).toBe('Kamigakari');
  });

  it('puts no word to a number the creation page has none for, and keeps the number as the sheet writes it', () => {
    const result = buildKmgkrCharasheetCharacter({
      pc_name: 'X',
      game: 'kmgkr',
      manual_shuzoku: '人間',
      shuzoku_type_id: '9',
      main_class: '',
      main_class_type_id: '',
      support_class: '補助',
      sub_class_type_id: '2',
      arms_name: ['架空の武器'],
      arms_is_equip: ['不明'],
      arms_yoho: ['3'],
      arms_cate: ['9'],
    })!;
    expect(findGroupFields(findSection(result.sections, 'プロフィール'), '基本')).toEqual([
      { label: '種族', value: '人間', kind: 'text' },
      { label: 'サブ称号', value: '補助 タイプB', kind: 'text' },
    ]);
    expect(findGroupFields(findSection(result.sections, 'データ'), '基本')).toEqual([
      { label: 'shuzoku_type_id', value: 9, kind: 'number' },
    ]);
    expect(findGroupFields(findSection(result.sections, '武器'), '架空の武器')).toEqual([
      { label: '装備', value: '不明', kind: 'text' },
      { label: '用法', value: 3, kind: 'number' },
      { label: 'カテゴリ', value: 9, kind: 'number' },
    ]);
  });
});

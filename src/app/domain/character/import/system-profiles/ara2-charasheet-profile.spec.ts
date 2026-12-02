import { parseCharasheetCharacter } from '@axe/domain/character/import/charasheet-character-parser';
import { ImportedCharacter, ImportedSection } from '@axe/domain/character/import/imported-character';
import { ImportedCharacterFactory } from '@axe/domain/character/import/imported-character-factory';
import {
  buildAra2CharasheetCharacter,
  isAra2CharasheetCharacter,
} from '@axe/domain/character/import/system-profiles/ara2-charasheet-profile';
import { parseCharasheetCharacterForSystem } from '@axe/domain/character/import/system-profiles/charasheet-profiles';

describe('buildAra2CharasheetCharacter', () => {
  // A made-up sheet in the shape the archive gives for that system: the ability table holds a row
  // per kind of value with a column per ability, 筋力 to 幸運, and the HP and the MP in the eighth and
  // ninth columns of the row rolled with.
  const ara2 = {
    pc_name: 'リーフ',
    game: 'ara2',
    color: '#3388cc',
    base64Image: 'iVBORw0KGgo=',
    url: 'https://charasheet.example/ara2/1',
    pc_making_environ: '作成メモ',
    pc_making_memo: '森の出身',
    shuzoku: 'エルダナーン',
    main_class: 'メイジ',
    support_class: 'セージ',
    age: '120',
    sex: '女',
    money: '150',
    V_level: '3',
    V_fate: '5',
    NK1: '6',
    NK2: '12',
    NK3: '9',
    NK4: '15',
    NK5: '11',
    NK6: '13',
    NK7: '8',
    NB1: '2',
    NB2: '4',
    NB3: '3',
    NB4: '5',
    NB5: '3',
    NB6: '4',
    NB7: '2',
    NP1: '2',
    NP2: '5',
    NP3: '3',
    NP4: '6',
    NP5: '4',
    NP6: '5',
    NP7: '3',
    NP8: '28',
    NP9: '40',
    THG1: '6',
    THG2: '5',
    THG3: '6',
    THG4: '7',
    THG5: '6',
    THG6: '8',
    THG7: '',
    dice_wanatanti: '2',
    dice_wanakaijo: '2',
    dice_kanti: '2',
    dice_sikibetu: '2',
    dice_kantei: '2',
    dice_majutu: '3',
    dice_juka: '',
    dice_meichu: '2',
    dice_attack: '2',
    dice_kaihi: '2',
    BSUM1T: '5',
    BSUM1R: '5',
    BSUM1L: '',
    BSUM2T: '7',
    BSUM2R: '7',
    BSUM2L: '',
    BSUM3: '4',
    BSUM4: '3',
    BSUM5: '6',
    BSUM6: '11',
    BSUM7: '9',
    IR_name: 'スタッフ',
    IR_type: '杖',
    BIR1: '0',
    BIR2: '5',
    BIR3: '-1',
    IR_shatei: '至近',
    IR_weight: '3',
    IR_price: '20',
    IL_name: '―',
    IL_type: '盾',
    BIL4: '1',
    IB_name: 'ローブ',
    IB_type: '服',
    BIB4: '2',
    BIB5: '3',
    IB_memo: '魔法防御+3',
    shuzoku_skill_name: '鷹の目',
    shuzoku_skill_timing: 'パッシヴ',
    shuzoku_skill_memo: '感知判定に+1',
    m_cls_skill_name: '火の矢',
    V_mcls_skill_lv: '1',
    m_cls_skill_timing: 'メジャー',
    m_cls_skill_hantei: '魔術',
    m_cls_skill_cost: '4',
    skill_name: ['癒しの風', '', '集中'],
    skill_lv: ['2', '1', '１'],
    skill_timing: ['メジャー', '', 'マイナー'],
    skill_hantei: ['魔術', '', '自動成功'],
    skill_taisho: ['単体', '', '自身'],
    skill_range: ['20m', '', '―'],
    skill_cost: ['5', '', '2'],
    skill_page: ['シーン1回', '', ''],
    skill_memo: ['HPを回復する', '', ''],
    skill_shozoku: ['アコライト', '', 'メイジ'],
    ippanskill_name: ['料理'],
    ippanskill_lv: ['1'],
    cone_name: ['師匠', ''],
    cone_kankei: ['恩人', '友人'],
    item_name: ['ポーション', ''],
    item_price: ['30', '10'],
  };

  function findSection(sections: ImportedSection[], label: string): ImportedSection | undefined {
    return sections.find((section) => section.label === label);
  }

  function findGroupFields(section: ImportedSection, groupLabel: string) {
    return section.groups.find((group) => group.label === groupLabel)?.fields ?? [];
  }

  function rollLines(character: ImportedCharacter): string[] {
    return character.commands.split('\n').filter((line) => line.includes('{'));
  }

  it('recognises the system', () => {
    expect(isAra2CharasheetCharacter(ara2)).toBe(true);
    expect(isAra2CharasheetCharacter({ pc_name: 'X', game: 'coc' })).toBe(false);
  });

  it('reads the seven abilities from the rows of base values, values and bonuses, 筋力 to 幸運', () => {
    const result = buildAra2CharasheetCharacter(ara2)!;
    expect(result.params).toEqual([
      { label: '筋力基本値', value: '6' },
      { label: '筋力', value: '2' },
      { label: '筋力B', value: '2' },
      { label: '器用基本値', value: '12' },
      { label: '器用', value: '5' },
      { label: '器用B', value: '4' },
      { label: '敏捷基本値', value: '9' },
      { label: '敏捷', value: '3' },
      { label: '敏捷B', value: '3' },
      { label: '知力基本値', value: '15' },
      { label: '知力', value: '6' },
      { label: '知力B', value: '5' },
      { label: '感知基本値', value: '11' },
      { label: '感知', value: '4' },
      { label: '感知B', value: '3' },
      { label: '精神基本値', value: '13' },
      { label: '精神', value: '5' },
      { label: '精神B', value: '4' },
      { label: '幸運基本値', value: '8' },
      { label: '幸運', value: '3' },
      { label: '幸運B', value: '2' },
      { label: 'レベル', value: '3' },
    ]);
  });

  it('takes the HP and the MP from the row rolled with and the fate as resources at their full value', () => {
    const result = buildAra2CharasheetCharacter(ara2)!;
    expect(result.statuses).toEqual([
      { label: 'HP', value: 28, max: 28 },
      { label: 'MP', value: 40, max: 40 },
      { label: 'フェイト', value: 5, max: 5 },
    ]);
  });

  it('takes the combat totals and each hand as the sheet holds them, leaving out what is blank', () => {
    const result = buildAra2CharasheetCharacter(ara2)!;
    expect(findGroupFields(findSection(result.sections, '戦闘')!, '基本')).toEqual([
      { label: '命中ダイス', value: 2, kind: 'number' },
      { label: '命中', value: 5, kind: 'number' },
      { label: '攻撃ダイス', value: 2, kind: 'number' },
      { label: '攻撃力', value: 7, kind: 'number' },
      { label: '回避ダイス', value: 2, kind: 'number' },
      { label: '回避', value: 4, kind: 'number' },
      { label: '物理防御力', value: 3, kind: 'number' },
      { label: '魔法防御力', value: 6, kind: 'number' },
      { label: '行動値', value: 11, kind: 'number' },
      { label: '移動力', value: 9, kind: 'number' },
      { label: '右手命中', value: 5, kind: 'number' },
      { label: '右手攻撃力', value: 7, kind: 'number' },
    ]);
  });

  it('takes the dice and the fixed value of each special check the sheet holds', () => {
    const result = buildAra2CharasheetCharacter(ara2)!;
    const checks = findGroupFields(findSection(result.sections, '判定')!, '特殊な判定');
    expect(checks.map((field) => field.label)).toEqual([
      'トラップ探知ダイス',
      'トラップ探知',
      'トラップ解除ダイス',
      'トラップ解除',
      '危険感知ダイス',
      '危険感知',
      'エネミー識別ダイス',
      'エネミー識別',
      'アイテム鑑定ダイス',
      'アイテム鑑定',
      '魔術判定ダイス',
      '魔術判定',
    ]);
    expect(checks).toContainEqual({ label: '魔術判定ダイス', value: 3, kind: 'number' });
    expect(checks).toContainEqual({ label: '魔術判定', value: 8, kind: 'number' });
  });

  it('lists each piece of equipment under its slot with the values of its row, passing over an empty slot', () => {
    const result = buildAra2CharasheetCharacter(ara2)!;
    const equipment = findSection(result.sections, '装備')!;
    expect(equipment.groups.map((group) => group.label)).toEqual(['右手', '胴部']);
    expect(findGroupFields(equipment, '右手')).toEqual([
      { label: '名称', value: 'スタッフ', kind: 'text' },
      { label: '種別', value: '杖', kind: 'text' },
      { label: '命中修正', value: 0, kind: 'number' },
      { label: '攻撃力修正', value: 5, kind: 'number' },
      { label: '回避修正', value: -1, kind: 'number' },
      { label: '射程', value: '至近', kind: 'text' },
      { label: '重量', value: 3, kind: 'number' },
      { label: '価格', value: 20, kind: 'number' },
    ]);
    expect(findGroupFields(equipment, '胴部')).toContainEqual({ label: '魔法防御力修正', value: 3, kind: 'number' });
    expect(findGroupFields(equipment, '胴部')).toContainEqual({
      label: '効果・備考',
      value: '魔法防御+3',
      kind: 'text',
    });
  });

  it('lists the race skill, the main class skill and the skill rows with their columns, passing over a nameless row', () => {
    const result = buildAra2CharasheetCharacter(ara2)!;
    const skills = findSection(result.sections, 'スキル')!;
    expect(skills.groups.map((group) => group.label)).toEqual(['鷹の目', '火の矢', '癒しの風', '集中']);
    expect(findGroupFields(skills, '火の矢')).toEqual([
      { label: 'SL', value: 1, kind: 'number' },
      { label: 'タイミング', value: 'メジャー', kind: 'text' },
      { label: '判定', value: '魔術', kind: 'text' },
      { label: 'コスト', value: 4, kind: 'number' },
    ]);
    expect(findGroupFields(skills, '癒しの風')).toContainEqual({ label: '制限', value: 'シーン1回', kind: 'text' });
    expect(findGroupFields(skills, '癒しの風')).toContainEqual({ label: '効果', value: 'HPを回復する', kind: 'text' });
    expect(findGroupFields(skills, '癒しの風')).toContainEqual({ label: '取得元', value: 'アコライト', kind: 'text' });
    expect(findGroupFields(skills, '集中')).toContainEqual({ label: 'SL', value: '１', kind: 'text' });
  });

  it('lists the general skills, the connections, the belongings and the profile', () => {
    const result = buildAra2CharasheetCharacter(ara2)!;
    expect(findSection(result.sections, '一般スキル')!.groups.map((group) => group.label)).toEqual(['料理']);
    expect(findSection(result.sections, 'コネクション')!.groups).toEqual([
      { label: '師匠', fields: [{ label: '関係', value: '恩人', kind: 'text' }] },
    ]);
    expect(findSection(result.sections, '所持品')!.groups.map((group) => group.label)).toEqual(['ポーション']);
    expect(findGroupFields(findSection(result.sections, 'プロフィール')!, '基本')).toEqual([
      { label: '種族', value: 'エルダナーン', kind: 'text' },
      { label: 'メインクラス', value: 'メイジ', kind: 'text' },
      { label: 'サポートクラス', value: 'セージ', kind: 'text' },
      { label: '年齢', value: 120, kind: 'number' },
      { label: '性別', value: '女', kind: 'text' },
      { label: '所持金', value: 150, kind: 'number' },
      { label: '容姿・経歴・その他メモ', value: '森の出身', kind: 'text' },
    ]);
  });

  it('takes the race typed in by hand where none is chosen', () => {
    const result = buildAra2CharasheetCharacter({ pc_name: 'X', game: 'ara2', shuzoku: '', manual_shuzoku: '人魚' })!;
    expect(findGroupFields(findSection(result.sections, 'プロフィール')!, '基本')).toEqual([
      { label: '種族', value: '人魚', kind: 'text' },
    ]);
  });

  it('builds the ability rolls, the special checks, the combat rolls and the weapon in hand into the palette', () => {
    const result = buildAra2CharasheetCharacter(ara2)!;
    expect(result.commands.split('\n')).toEqual([
      '2d6 【判定】',
      '◆能力値',
      '2d6+{筋力} 【筋力判定】',
      '2d6+{器用} 【器用判定】',
      '2d6+{敏捷} 【敏捷判定】',
      '2d6+{知力} 【知力判定】',
      '2d6+{感知} 【感知判定】',
      '2d6+{精神} 【精神判定】',
      '2d6+{幸運} 【幸運判定】',
      '◆特殊な判定',
      '{トラップ探知ダイス}d6+{トラップ探知} 【トラップ探知】',
      '{トラップ解除ダイス}d6+{トラップ解除} 【トラップ解除】',
      '{危険感知ダイス}d6+{危険感知} 【危険感知】',
      '{エネミー識別ダイス}d6+{エネミー識別} 【エネミー識別】',
      '{アイテム鑑定ダイス}d6+{アイテム鑑定} 【アイテム鑑定】',
      '{魔術判定ダイス}d6+{魔術判定} 【魔術判定】',
      '◆戦闘',
      '{命中ダイス}d6+{命中} 【命中判定】',
      '{攻撃ダイス}d6+{攻撃力} 【ダメージ】',
      '{回避ダイス}d6+{回避} 【回避判定】',
      '◆武器',
      '{命中ダイス}d6+{右手命中} 【スタッフ 命中判定】',
      '{攻撃ダイス}d6+{右手攻撃力} 【スタッフ ダメージ】',
    ]);
  });

  it('fills in every reference of the palette from the piece built out of it', () => {
    const imported = buildAra2CharasheetCharacter(ara2)!;
    const character = ImportedCharacterFactory.create(imported, '');
    const palette = character.chatPalette!;
    const detail = character.detailDataElement!;

    expect(palette.dicebot).toBe('Arianrhod');
    for (const line of rollLines(imported)) {
      expect(palette.evaluate(line, detail)).not.toMatch(/[{}]/);
    }
    expect(palette.evaluate('2d6+{感知}', detail)).toBe('2d6+4');
    expect(palette.evaluate('{魔術判定ダイス}d6+{魔術判定}', detail)).toBe('3d6+8');
    expect(palette.evaluate('{攻撃ダイス}d6+{右手攻撃力}', detail)).toBe('2d6+7');
    expect(palette.evaluate('{HP}/{MP}/{フェイト}', detail)).toBe('28/40/5');
  });

  it('leaves out a roll whose value another item of the same name would hide', () => {
    const result = buildAra2CharasheetCharacter({ ...ara2, ippanskill_name: ['命中'] })!;
    expect(result.commands).not.toContain('{命中ダイス}d6+{命中} 【命中判定】');
    expect(result.commands).toContain('{命中ダイス}d6+{右手命中} 【スタッフ 命中判定】');
  });

  it('copes with a sheet holding nothing but its name and system', () => {
    const result = buildAra2CharasheetCharacter({ pc_name: '空', game: 'ara2' })!;
    expect(result.statuses).toEqual([]);
    expect(result.params).toEqual([]);
    expect(result.sections).toEqual([]);
    expect(result.commands).toBe('2d6 【判定】');
  });

  it('keeps a value written in full-width digits as written rather than making a number of it', () => {
    const result = buildAra2CharasheetCharacter({ pc_name: 'X', game: 'ara2', NP1: '２', NP8: '２８', V_fate: '5' })!;
    expect(result.statuses).toEqual([{ label: 'フェイト', value: 5, max: 5 }]);
    expect(result.params).toContainEqual({ label: '筋力', value: '２' });
    expect(result.params).toContainEqual({ label: 'HP', value: '２８' });
  });

  it('carries the name, the colour, the portrait, the notes and the address on the way in, as the general reading does', () => {
    const general = parseCharasheetCharacter(ara2)!;
    const result = parseCharasheetCharacterForSystem(ara2)!;
    expect(result.dicebot).toBe('Arianrhod');
    expect(result.name).toBe(general.name);
    expect(result.color).toBe(general.color);
    expect(result.iconUrl).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(result.iconUrl).toBe(general.iconUrl);
    expect(result.memo).toBe('作成メモ');
    expect(result.memo).toBe(general.memo);
    expect(result.externalUrl).toBe(general.externalUrl);
    expect(result.statuses.map((status) => status.label)).toEqual(['HP', 'MP', 'フェイト']);
  });
});

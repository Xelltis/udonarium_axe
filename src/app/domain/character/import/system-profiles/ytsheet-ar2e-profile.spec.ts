import { parseImportedCharacterJson } from '@axe/domain/character/import/character-import-format';
import { ImportedCharacter, ImportedSection } from '@axe/domain/character/import/imported-character';
import { ImportedCharacterFactory } from '@axe/domain/character/import/imported-character-factory';
import {
  buildYtsheetAr2eCharacter,
  isYtsheetAr2eCharacter,
} from '@axe/domain/character/import/system-profiles/ytsheet-ar2e-profile';
import { parseYtsheetCharacter } from '@axe/domain/character/import/ytsheet-character-parser';

describe('buildYtsheetAr2eCharacter', () => {
  // A made-up player character in the shape the sheet service gives for that system.
  const ar2e = {
    sheetURL: 'https://yutorize.work/ytsheet/ar2e/?id=madeUp01',
    ver: '1.30.000',
    id: 'madeUp01',
    mode: 'json',
    characterName: 'ミナ',
    color: '#cc6633',
    sheetDescriptionM: '種族:半妖精 メイン:ウォーリア',
    playerName: 'PL',
    level: '5',
    race: 'free',
    raceFree: '半妖精',
    gender: '女',
    age: '18',
    classMain: 'ウォーリア',
    classSupport: 'アコライト',
    classTitle: '',
    guildName: '銀の灯',
    classMainLv1: 'ウォーリア',
    freeNote: '北の村の出身。\n剣の修行中。',
    moneyTotal: '120',
    items: 'ポーション×2\nロープ',
    hpTotal: '45',
    mpTotal: '30',
    fateTotal: '6',
    fateLimit: '4',
    sttStrBase: '15',
    sttStrTotal: '7',
    sttDexBase: '12',
    sttDexTotal: '5',
    sttAgiBase: '10',
    sttAgiTotal: '4',
    sttIntBase: '7',
    sttIntTotal: '2',
    sttSenBase: '9',
    sttSenTotal: '3',
    sttMndBase: '8',
    sttMndTotal: '3',
    sttLukBase: '11',
    sttLukTotal: '4',
    rollStrDice: '2',
    rollStr: '7',
    rollStrDiceAdd: '0',
    rollDexDice: '2',
    rollDex: '5',
    rollAgiDice: '2',
    rollAgi: '4',
    rollIntDice: '2',
    rollInt: '2',
    rollSenDice: '2',
    rollSen: '3',
    rollMndDice: '2',
    rollMnd: '3',
    rollLukDice: '3',
    rollLuk: '4',
    rollTrapDetectDice: '2',
    rollTrapDetect: '3',
    rollMagicDice: '2',
    rollMagic: '2',
    rollOddCheckDice: '2',
    rollOddCheck: '1',
    battleDiceAcc: '2',
    battleTotalAcc: '8',
    battleDiceAtk: '2',
    battleTotalAtk: '15',
    battleDiceEva: '2',
    battleTotalEva: '6',
    battleTotalDef: '9',
    battleTotalMDef: '4',
    battleTotalIni: '10',
    battleTotalMove: '12',
    battleTotalAccR: '8',
    battleTotalAtkR: '15',
    battleTotalAccL: '7',
    battleTotalAtkL: '9',
    armamentHandRName: 'ブロードソード',
    armamentHandRType: '片手剣',
    armamentHandRAcc: '0',
    armamentHandRAtk: '8',
    armamentHandLName: 'ダガー',
    armamentHandLType: '短剣',
    armamentHandLAtk: '3',
    armamentHeadName: 'サークレット',
    armamentHeadMDef: '1',
    skillNum: '3',
    skill1Name: '剣の舞',
    skill1Type: 'power',
    skill1Lv: '1',
    skill1Timing: 'メジャー',
    skill1Roll: '命中判定',
    skill1Cost: '4',
    skill1Note: '効果文',
    skill2Name: '',
    skill2Lv: '1',
    skill3Name: '料理',
    skill3Type: 'general',
    skill3Lv: '２',
    skill4Name: '数より後ろの行',
    geisNum: '1',
    geis1Name: '誓い',
    geis1Cost: '10',
    geis1Note: '恩恵の文',
    connectionNum: '1',
    connection1Name: '師匠',
    connection1Relation: '恩人',
    connection1Note: '備考の文',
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

  it('recognises a player character of that system by its address, and nothing else', () => {
    expect(isYtsheetAr2eCharacter(ar2e)).toBe(true);
    expect(isYtsheetAr2eCharacter({ ...ar2e, type: 'm' })).toBe(false);
    expect(isYtsheetAr2eCharacter({ ...ar2e, sheetURL: 'https://yutorize.work/ytsheet/sw2.5/?id=x' })).toBe(false);
    expect(isYtsheetAr2eCharacter({ pc_name: 'X', game: 'ara2' })).toBe(false);
  });

  it('is what a pasted sheet of that system becomes, carrying the name, the colour and the notes as the general reading does', () => {
    const general = parseYtsheetCharacter(ar2e)!;
    const result = parseImportedCharacterJson(ar2e)!;
    expect(result.sourceFormat).toBe('ytsheet');
    expect(result.dicebot).toBe('Arianrhod');
    expect(result.name).toBe('ミナ');
    expect(result.name).toBe(general.name);
    expect(result.color).toBe('#cc6633');
    expect(result.color).toBe(general.color);
    expect(result.memo).toBe('種族:半妖精 メイン:ウォーリア');
    expect(result.memo).toBe(general.memo);
    expect(result.sections.some((section) => section.label === 'データ')).toBe(false);
  });

  it('takes the HP, the MP and the fate as resources at their full value', () => {
    const result = buildYtsheetAr2eCharacter(ar2e)!;
    expect(result.statuses).toEqual([
      { label: 'HP', value: 45, max: 45 },
      { label: 'MP', value: 30, max: 30 },
      { label: 'フェイト', value: 6, max: 6 },
    ]);
  });

  it('takes the base value and the value of each ability, 筋力 to 幸運, the limit on fate and the level', () => {
    const result = buildYtsheetAr2eCharacter(ar2e)!;
    expect(result.params).toEqual([
      { label: '筋力基本値', value: '15' },
      { label: '筋力', value: '7' },
      { label: '器用基本値', value: '12' },
      { label: '器用', value: '5' },
      { label: '敏捷基本値', value: '10' },
      { label: '敏捷', value: '4' },
      { label: '知力基本値', value: '7' },
      { label: '知力', value: '2' },
      { label: '感知基本値', value: '9' },
      { label: '感知', value: '3' },
      { label: '精神基本値', value: '8' },
      { label: '精神', value: '3' },
      { label: '幸運基本値', value: '11' },
      { label: '幸運', value: '4' },
      { label: 'フェイト使用上限', value: '4' },
      { label: 'レベル', value: '5' },
    ]);
  });

  it('takes the dice and the value of each check, keeping a check it has no name for under its own', () => {
    const result = buildYtsheetAr2eCharacter(ar2e)!;
    const checks = findSection(result.sections, '判定')!;
    expect(findGroupFields(checks, '能力値判定').slice(0, 2)).toEqual([
      { label: '筋力判定ダイス', value: 2, kind: 'number' },
      { label: '筋力判定', value: 7, kind: 'number' },
    ]);
    expect(findGroupFields(checks, '能力値判定')).toHaveLength(14);
    expect(findGroupFields(checks, '特殊な判定')).toEqual([
      { label: 'トラップ探知ダイス', value: 2, kind: 'number' },
      { label: 'トラップ探知', value: 3, kind: 'number' },
      { label: '魔術判定ダイス', value: 2, kind: 'number' },
      { label: '魔術判定', value: 2, kind: 'number' },
      { label: 'OddCheck判定ダイス', value: 2, kind: 'number' },
      { label: 'OddCheck判定', value: 1, kind: 'number' },
    ]);
  });

  it('takes the combat totals and each hand as the sheet works them out', () => {
    const result = buildYtsheetAr2eCharacter(ar2e)!;
    expect(findGroupFields(findSection(result.sections, '戦闘')!, '基本')).toEqual([
      { label: '命中ダイス', value: 2, kind: 'number' },
      { label: '命中', value: 8, kind: 'number' },
      { label: '攻撃ダイス', value: 2, kind: 'number' },
      { label: '攻撃力', value: 15, kind: 'number' },
      { label: '回避ダイス', value: 2, kind: 'number' },
      { label: '回避', value: 6, kind: 'number' },
      { label: '物理防御力', value: 9, kind: 'number' },
      { label: '魔法防御力', value: 4, kind: 'number' },
      { label: '行動値', value: 10, kind: 'number' },
      { label: '移動力', value: 12, kind: 'number' },
      { label: '右手命中', value: 8, kind: 'number' },
      { label: '右手攻撃力', value: 15, kind: 'number' },
      { label: '左手命中', value: 7, kind: 'number' },
      { label: '左手攻撃力', value: 9, kind: 'number' },
    ]);
  });

  it('lists the equipment by slot, keeping a slot it has no name for under its own', () => {
    const result = buildYtsheetAr2eCharacter(ar2e)!;
    const equipment = findSection(result.sections, '装備')!;
    expect(equipment.groups.map((group) => group.label)).toEqual(['右手', '左手', 'Head']);
    expect(findGroupFields(equipment, '右手')).toEqual([
      { label: '名称', value: 'ブロードソード', kind: 'text' },
      { label: '種別', value: '片手剣', kind: 'text' },
      { label: '命中修正', value: 0, kind: 'number' },
      { label: '攻撃力修正', value: 8, kind: 'number' },
    ]);
    expect(findGroupFields(equipment, 'Head')).toEqual([
      { label: '名称', value: 'サークレット', kind: 'text' },
      { label: '魔法防御力修正', value: 1, kind: 'number' },
    ]);
  });

  it('lists the skills up to the count the sheet gives, with the words its page shows for where each came from', () => {
    const result = buildYtsheetAr2eCharacter(ar2e)!;
    const skills = findSection(result.sections, 'スキル')!;
    expect(skills.groups.map((group) => group.label)).toEqual(['剣の舞', '料理']);
    expect(findGroupFields(skills, '剣の舞')).toEqual([
      { label: 'SL', value: 1, kind: 'number' },
      { label: 'タイミング', value: 'メジャー', kind: 'text' },
      { label: '判定', value: '命中判定', kind: 'text' },
      { label: 'コスト', value: 4, kind: 'number' },
      { label: '効果', value: '効果文', kind: 'text' },
      { label: '取得元', value: 'パワー（ウォーリア）', kind: 'text' },
    ]);
    expect(findGroupFields(skills, '料理')).toEqual([
      { label: 'SL', value: '２', kind: 'text' },
      { label: '取得元', value: '一般', kind: 'text' },
    ]);
  });

  it('lists the geis, the connections, the belongings and the profile', () => {
    const result = buildYtsheetAr2eCharacter(ar2e)!;
    expect(findSection(result.sections, '誓約')!.groups).toEqual([
      {
        label: '誓い',
        fields: [
          { label: '成長点', value: 10, kind: 'number' },
          { label: '恩恵・束縛など', value: '恩恵の文', kind: 'text' },
        ],
      },
    ]);
    expect(findSection(result.sections, 'コネクション')!.groups).toEqual([
      {
        label: '師匠',
        fields: [
          { label: '関係', value: '恩人', kind: 'text' },
          { label: '備考', value: '備考の文', kind: 'text' },
        ],
      },
    ]);
    expect(findGroupFields(findSection(result.sections, '所持品')!, '基本')).toEqual([
      { label: '携行品・所持品', value: 'ポーション×2\nロープ', kind: 'note' },
    ]);
    expect(findGroupFields(findSection(result.sections, 'プロフィール')!, '基本')).toEqual([
      { label: '種族', value: '半妖精', kind: 'text' },
      { label: 'メインクラス', value: 'ウォーリア', kind: 'text' },
      { label: 'サポートクラス', value: 'アコライト', kind: 'text' },
      { label: '所属ギルド', value: '銀の灯', kind: 'text' },
      { label: '年齢', value: 18, kind: 'number' },
      { label: '性別', value: '女', kind: 'text' },
      { label: 'PL', value: 'PL', kind: 'text' },
      { label: '所持金', value: 120, kind: 'number' },
      { label: '容姿・経歴・その他メモ', value: '北の村の出身。\n剣の修行中。', kind: 'note' },
    ]);
  });

  it('builds the checks the sheet works out, the combat rolls and each weapon in hand into the palette', () => {
    const result = buildYtsheetAr2eCharacter(ar2e)!;
    expect(result.commands.split('\n')).toEqual([
      '2d6 【判定】',
      '◆能力値',
      '{筋力判定ダイス}d6+{筋力判定} 【筋力判定】',
      '{器用判定ダイス}d6+{器用判定} 【器用判定】',
      '{敏捷判定ダイス}d6+{敏捷判定} 【敏捷判定】',
      '{知力判定ダイス}d6+{知力判定} 【知力判定】',
      '{感知判定ダイス}d6+{感知判定} 【感知判定】',
      '{精神判定ダイス}d6+{精神判定} 【精神判定】',
      '{幸運判定ダイス}d6+{幸運判定} 【幸運判定】',
      '◆特殊な判定',
      '{トラップ探知ダイス}d6+{トラップ探知} 【トラップ探知】',
      '{魔術判定ダイス}d6+{魔術判定} 【魔術判定】',
      '{OddCheck判定ダイス}d6+{OddCheck判定} 【OddCheck判定】',
      '◆戦闘',
      '{命中ダイス}d6+{命中} 【命中判定】',
      '{攻撃ダイス}d6+{攻撃力} 【ダメージ】',
      '{回避ダイス}d6+{回避} 【回避判定】',
      '◆武器',
      '{命中ダイス}d6+{右手命中} 【ブロードソード 命中判定】',
      '{攻撃ダイス}d6+{右手攻撃力} 【ブロードソード ダメージ】',
      '{命中ダイス}d6+{左手命中} 【ダガー 命中判定】',
      '{攻撃ダイス}d6+{左手攻撃力} 【ダガー ダメージ】',
    ]);
  });

  it('writes a weapon named with braces or across lines into the palette on one line, reading as no reference', () => {
    const result = buildYtsheetAr2eCharacter({ ...ar2e, armamentHandRName: '杖{命中}\nの改' })!;

    expect(result.commands.split('\n')).toContain('{命中ダイス}d6+{右手命中} 【杖｛命中｝ の改 命中判定】');
  });

  it('fills in every reference of the palette from the piece built out of it', () => {
    const imported = buildYtsheetAr2eCharacter(ar2e)!;
    const character = ImportedCharacterFactory.create(imported, '');
    const palette = character.chatPalette!;
    const detail = character.detailDataElement!;

    expect(palette.dicebot).toBe('Arianrhod');
    for (const line of rollLines(imported)) {
      expect(palette.evaluate(line, detail)).not.toMatch(/[{}]/);
    }
    expect(palette.evaluate('{幸運判定ダイス}d6+{幸運判定}', detail)).toBe('3d6+4');
    expect(palette.evaluate('{攻撃ダイス}d6+{左手攻撃力}', detail)).toBe('2d6+9');
  });

  it('rolls two dice plus the ability where an older sheet works out no check of its own', () => {
    const result = buildYtsheetAr2eCharacter({
      sheetURL: 'https://yutorize.work/ytsheet/ar2e/?id=madeUp02',
      characterName: '古いシート',
      sttStrBase: '12',
      sttStrTotal: '4',
      rollStr: '4',
    })!;
    expect(result.commands.split('\n')).toEqual(['2d6 【判定】', '◆能力値', '2d6+{筋力} 【筋力判定】']);
  });

  it('copes with a sheet holding nothing but its address and name', () => {
    const result = buildYtsheetAr2eCharacter({
      sheetURL: 'https://yutorize.work/ytsheet/ar2e/?id=madeUp03',
      characterName: '空',
    })!;
    expect(result.name).toBe('空');
    expect(result.statuses).toEqual([]);
    expect(result.params).toEqual([]);
    expect(result.sections).toEqual([]);
    expect(result.commands).toBe('2d6 【判定】');
  });

  it('keeps a value written in full-width digits as written rather than making a number of it', () => {
    const result = buildYtsheetAr2eCharacter({
      sheetURL: 'https://yutorize.work/ytsheet/ar2e/?id=madeUp04',
      characterName: 'X',
      hpTotal: '４５',
      sttStrTotal: '７',
      skillNum: '２',
      skill1Name: '料理',
    })!;
    expect(result.statuses).toEqual([]);
    expect(result.params).toEqual([
      { label: '筋力', value: '７' },
      { label: 'HP', value: '４５' },
    ]);
    expect(findSection(result.sections, 'スキル')!.groups.map((group) => group.label)).toEqual(['料理']);
  });
});

import { ImportedCharacter } from '@axe/domain/character/import/imported-character';
import { loadSheetLayouts } from '@axe/domain/character/import/system-profiles/sheet-layouts';
import { parseYtsheetCharacterForSystem } from '@axe/domain/character/import/system-profiles/ytsheet-profiles';

const sheet = (system: string, data: Record<string, unknown>): ImportedCharacter =>
  parseYtsheetCharacterForSystem({
    ver: '2.01',
    sheetURL: `https://yutorize.work/ytsheet/${system}/?id=abc`,
    characterName: '架空',
    ...data,
  })!;

describe('parseYtsheetCharacterForSystem', () => {
  beforeAll(() => loadSheetLayouts());

  it('takes what the piece spends from the units the sheet itself keeps, whatever the system', () => {
    const character = sheet('gc', {
      unitStatus: [{ HP: '20/29' }, { 天運: '3/6' }, { 行動値: '13' }, { 備考: '休み' }],
    });

    expect(character.statuses).toEqual([
      { label: 'HP', value: 20, max: 29 },
      { label: '天運', value: 3, max: 6 },
      { label: '行動値', value: 13, max: 13, rises: true },
    ]);
  });

  it('keeps what the sheet counts among what is spent from standing beside it as a value too', () => {
    const { params, statuses } = sheet('vc', { unitStatus: [{ HP: '20/29' }, { 行動値: '13' }], battleTotalIni: '13' });

    expect(statuses.map(({ label }) => label)).toEqual(['HP', '行動値']);
    expect(params.map(({ label }) => label)).not.toContain('行動値');
  });

  it('says in words what was picked among the buttons of a form', () => {
    const fields = sheet('sw2.5', { fellowExpCheck: '0', fellowRewardCheck: '1' }).sections.flatMap(({ groups }) =>
      groups.flatMap((group) => group.fields.map(({ label, value }) => [label, value]))
    );

    expect(fields).toEqual([
      ['経験点', 'なし'],
      ['報酬', '要望'],
    ]);
  });

  it('tells the two editions of a system apart by the address of the sheet', () => {
    const abilities = { level: '3', sttStr: '20', bonusStr: '3' };

    expect(sheet('sw2.0', abilities).dicebot).toBe('SwordWorld2.0');
    expect(sheet('sw2.5', abilities).dicebot).toBe('SwordWorld2.5');
    expect(sheet('sw2.0', abilities).commands).toContain('2d6+{冒険者レベル}+{筋力B} 【冒険者+筋力】');
  });

  it('rolls the skills of a sheet with their abilities, and its combos as they are written', () => {
    const { commands } = sheet('dx3rd', {
      sttTotalBody: '3',
      sttTotalMind: '6',
      skillTotalMelee: '2',
      skillKnow1Name: 'レネゲイド',
      skillTotalKnow1: '1',
      combo1Name: '渾身撃',
      combo1Dice1: '8',
      combo1Crit1: '7',
      combo1Fixed1: '3',
      combo1Condition1: '100%以上',
      combo1Atk1: '12',
    });

    expect(commands.split('\n')).toEqual(
      expect.arrayContaining([
        '{肉体}DX+{白兵} 【白兵】',
        '{精神}DX+1 【知識:レネゲイド】',
        '8DX7+3 【渾身撃 100%以上 攻撃力12】',
      ])
    );
  });

  it('leaves off the magic nobody learnt, which the sheet holds as nought', () => {
    const character = sheet('sw2.5', {
      level: '5',
      sttStr: '12',
      bonusStr: '2',
      magicPowerSor: '0',
      magicPowerPri: '8',
    });

    expect(character.params.map(({ label }) => label)).toContain('神聖魔法の魔力');
    expect(character.params.map(({ label }) => label)).not.toContain('真語魔法の魔力');
    expect(character.commands).toContain('2d6+{神聖魔法の魔力} 【神聖魔法 行使】');
  });

  it('reads the text of a sheet as it was typed', () => {
    const character = sheet('gs', { items: '&lt;松明&gt; 2本&lt;br&gt;ロープ &amp; 鉤' });
    const fields = character.sections.flatMap((section) => section.groups.flatMap((group) => group.fields));

    expect(fields.find((field) => field.label === '所持品')?.value).toBe('<松明> 2本\nロープ & 鉤');
  });

  it('still reads a system whose page is not known here', () => {
    const character = sheet('newgame', { weapon1Name: '剣', weapon1Power: '3' });

    expect(character.name).toBe('架空');
    expect(character.sections.some((section) => section.label === '武器')).toBe(true);
  });

  it('returns nothing for anything but a sheet of the service', () => {
    expect(parseYtsheetCharacterForSystem({ foo: 'bar' })).toBeNull();
    expect(parseYtsheetCharacterForSystem('text')).toBeNull();
  });
});

import type { GameCharacter } from '@axe/domain/character/game-character';
import { ImportedCharacterFactory } from '@axe/domain/character/import/imported-character-factory';
import { damageBonusLines } from '@axe/domain/character/import/system-profiles/coc-charasheet-shared';
import { buildCoc6CharasheetCharacter } from '@axe/domain/character/import/system-profiles/coc6-charasheet-profile';
import { buildCoc7CharasheetCharacter } from '@axe/domain/character/import/system-profiles/coc7-charasheet-profile';
import { buildMacroMessage } from '@axe/domain/chat/character-macro';
import { DiceBot } from '@axe/domain/dice/dice-bot';

/** Weapons and belongings gone by the names of skills, of an ability and of a resource, as players write them. */
const NAMED_AS_OTHERS = { arms_name: ['日本刀', '回避', 'STR', ''], item_name: ['図書館', '正気度', ''] };

/** What an investigator's sheet of the earlier edition may hold that a palette line is broken by. */
const EARLIER = {
  pc_name: '探索者',
  game: 'coc',
  NA1: 11,
  NA2: 12,
  NA9: 11,
  NA11: 80,
  SAN_Max: 99,
  SAN_Left: '80',
  dmg_bonus: '-1d4',
  unten_bunya: '自動車',
  mylang_name: '日本語',
  geijutu_bunya: '',
  TBAP: ['74', '25', '25', '50', '25', '25', '20', '20', '30', '30', '30', '25', '61', '40'],
  TBAName: ['日本刀', '変｛身｝'],
  TFAP: ['30', '1', '15', '10', '25', '10', '10', '1', '10', '40', '45', '75'],
  TAAP: ['45', '20'],
  TCAP: ['5', '15', '15', '5', '60', '33', '34'],
  TCAName: ['他の言語（英語）', 'ＲＰＧ：芸術/演奏'],
  TKAP: ['5', '5', '1', '0', '15'],
  ...NAMED_AS_OTHERS,
};

/** The same of the later edition, whose own skills are named with a slash and stand twice, told apart by their fields alone. */
const LATER = {
  pc_name: '探索者',
  game: 'coc7',
  NA1: 65,
  NA10: 12,
  SAN_Max: '99',
  SAN_Left: '61',
  Luck_Left: '39',
  dmg_bonus: '-1',
  SKAN: [
    '威圧',
    '威圧',
    '芸術/製作',
    '芸術/製作',
    '近接戦闘',
    '近接戦闘',
    '科学',
    '科学',
    '射撃（拳銃）',
    '回避',
    '日本刀',
    '',
  ],
  SKAM: ['', '', '*', '*絵画', '格闘', '刀剣', '*', '', '拳銃', '', '', ''],
  SKAP: ['15', '20', '5', '45', '60', '20', '21', '71', '50', '32.5', '61', ''],
  SKTP: ['0', '4', '3', '3', '0', '0', '5', '5', '0', '0', '0', '0'],
  ...NAMED_AS_OTHERS,
};

const SHEETS = [
  { edition: 'the earlier edition', dicebot: 'Cthulhu', read: () => buildCoc6CharasheetCharacter(EARLIER)! },
  { edition: 'the later edition', dicebot: 'Cthulhu7th', read: () => buildCoc7CharasheetCharacter(LATER)! },
];

function linesOf(piece: GameCharacter): string[] {
  return piece.chatPalette!.paletteLines.map(({ palette }) => palette);
}

/** What a line under a label says as it is sent, without the label. */
function saidUnder(piece: GameCharacter, label: string): string[] {
  return linesOf(piece)
    .filter((line) => line.endsWith(` 【${label}】`))
    .map((line) => buildMacroMessage(piece, line, [], '').text.replace(` 【${label}】`, ''));
}

describe('the palette of an investigator off the sheet archive', () => {
  it.each(SHEETS)('rolls every one of its lines, each against a number, in $edition', async ({ dicebot, read }) => {
    const system = await DiceBot.loadGameSystemAsync(dicebot);
    const piece = ImportedCharacterFactory.create(read(), '');
    const lines = linesOf(piece).filter((line) => !line.startsWith('◆'));
    expect(lines.length).toBeGreaterThan(12);

    const unrolled = lines
      .map((line) => buildMacroMessage(piece, line, [], '').text)
      .filter((said) => /[{｛]/.test(said) || /<=(?!\d+(?:\*5)? )/.test(said) || !system.eval(said)?.text);
    expect(unrolled).toEqual([]);
  });

  it('reads each skill, ability and resource rather than what else goes by its name', () => {
    const earlier = ImportedCharacterFactory.create(SHEETS[0].read(), '');
    expect(saidUnder(earlier, 'STR')).toEqual(['CCB<=11*5']);
    expect(saidUnder(earlier, '正気度ロール')).toEqual(['CCB<=80']);
    expect(saidUnder(earlier, '回避')).toEqual(['CCB<=74']);
    expect(saidUnder(earlier, '日本刀')).toEqual(['CCB<=61']);
    expect(saidUnder(earlier, '他の言語(英語)')).toEqual(['CCB<=33']);
    expect(saidUnder(earlier, 'RPG:芸術/演奏')).toEqual(['CCB<=34']);

    const later = ImportedCharacterFactory.create(SHEETS[1].read(), '');
    expect(saidUnder(later, '威圧')).toEqual(['CC<=15', 'CC<=20']);
    expect(saidUnder(later, '芸術/製作')).toEqual(['CC<=5']);
    expect(saidUnder(later, '科学_2')).toEqual(['CC<=71']);
  });

  it('names a skill with its field, once, and leaves out the mark of a field to be filled in', () => {
    const labels = (section: ReturnType<(typeof SHEETS)[0]['read']>) =>
      section.sections
        .find(({ label }) => label === '技能')!
        .groups.flatMap(({ fields }) => fields.map(({ label }) => label));

    const earlier = SHEETS[0].read();
    expect(labels(earlier)).toEqual(expect.arrayContaining(['運転(自動車)', '母国語(日本語)', '芸術', '変(身)']));
    expect(JSON.stringify(earlier.sections)).not.toContain('unten_bunya');
    expect(labels(SHEETS[1].read())).toEqual([
      '威圧',
      '近接戦闘(格闘)',
      '近接戦闘(刀剣)',
      '射撃(拳銃)',
      '回避',
      '日本刀',
      '威圧',
      '芸術/製作',
      '芸術/製作(絵画)',
      '科学',
      '科学_2',
    ]);
  });

  it('writes a reference by name alone where nothing else goes by it', () => {
    const piece = ImportedCharacterFactory.create(SHEETS[1].read(), '');
    expect(linesOf(piece)).toEqual(
      expect.arrayContaining([
        'CC<={芸術/製作(絵画)} 【芸術/製作(絵画)】',
        'CC<={幸運} 【幸運】',
        'CC<={技能/戦闘技能/日本刀} 【日本刀】',
        'CC<={パラメータ/基本/STR} 【STR】',
      ])
    );
  });

  it.each([
    ['1d4', '1d4'],
    ['+1D6', '1D6'],
    ['-1d4', '-1d4'],
    ['１Ｄ４', '1D4'],
    ['-1', 'C(-1)'],
    ['+2', 'C(2)'],
  ])('rolls a damage bonus of %s as %s', (written, rolled) => {
    expect(damageBonusLines({ dmg_bonus: written })).toEqual(['◆戦闘', `${rolled} 【ダメージボーナス】`]);
  });

  it.each(['0', '+0', '', 'なし', 'd', undefined])('leaves out a damage bonus of %s', (written) => {
    expect(damageBonusLines({ dmg_bonus: written })).toEqual([]);
  });
});

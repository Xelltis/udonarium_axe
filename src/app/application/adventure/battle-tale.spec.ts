import { type TaleNames, taleOf } from '@axe/application/adventure/battle-tale';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { THING_WORDS, thingName } from '@axe/application/adventure/thing-names';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { SUPPORTED_LANGS } from '@axe/application/i18n/transloco.config';
import { scenesOf } from '@axe/domain/adventure/beat-look';
import type { Beat } from '@axe/domain/rules5e/battle';
import { doubleIdOf } from '@axe/domain/rules5e/doubles';
import { prisonIdOf } from '@axe/domain/rules5e/imprisoning';
import { jarIdOf } from '@axe/domain/rules5e/magic-jar';
import { tieIdOf } from '@axe/domain/rules5e/struck-things';
import { sectionIdOf } from '@axe/domain/rules5e/wall-sections';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const NAMES: Record<string, string> = { f: '戦士', c: '神官', g: 'グール', s: 'スケルトン' };

const names: TaleNames = {
  nameOf: (id) => NAMES[id],
  isHero: (id) => id === 'f' || id === 'c',
  words: new RulesWords(() => '', rulesNames(), rulesShelf('5.2.1').spellOf).said(),
};
const told = (...beats: Beat[]) =>
  scenesOf(beats).map((scene) => decodeI18nMessage(taleOf(scene, names), createSyncTranslate('ja')));

const roll = (total: number) => ({ faces: [total], mode: 'plain' as const, bonus: 0, total });
const struck = (over: Partial<Extract<Beat, { is: 'attack' }>> = {}): Beat => ({
  is: 'attack',
  who: 'f',
  target: 'g',
  name: 'Longsword',
  roll: roll(20),
  ac: 12,
  hit: true,
  crit: false,
  far: false,
  types: ['slashing'],
  ...over,
});
const hurt = (who: string, ...parts: Extract<Beat, { is: 'hurt' }>['parts']): Beat => ({
  is: 'hurt',
  who,
  name: '',
  amount: parts.reduce((sum, part) => sum + part.amount, 0),
  parts,
  hp: 0,
  tempHp: 0,
});

describe('battle-tale', () => {
  it('tells what goes into a hand and out of it, and what was shot being found again', () => {
    expect(
      told({ is: 'stow', who: 'f', name: 'Longsword' }, { is: 'stow', who: 'f', name: 'Dagger', draws: true })
    ).toEqual(['戦士は長剣をしまった、戦士は短剣を手に取った']);
    expect(told({ is: 'gathers', who: 'f', found: { arrow: 6, 'silvered/bolt': 1 } })).toEqual([
      '戦士は撃った矢弾を探し、半分を拾い集めた（矢×6、銀の太矢×1）',
    ]);
  });

  it('tells what somebody goes about with falling off them as they change shape, and going on again', () => {
    expect(told({ is: 'sheds', who: 'f' })).toEqual(['戦士の装備が床に落ちた']);
    expect(told({ is: 'dresses', who: 'f' })).toEqual(['戦士は装備を身に着け直した']);
  });

  it('tells a blow with its roll, its harm kind by kind and what became of whom it struck', () => {
    const beats: Beat[] = [
      struck(),
      hurt(
        'g',
        { type: 'slashing', amount: 4 },
        { type: 'slashing', amount: 2 },
        { type: 'fire', amount: 1, as: 'half' }
      ),
      { is: 'boon', who: 'g', name: 'Longsword', on: true },
      { is: 'dead', who: 'g' },
    ];
    expect(told(...beats)).toEqual([
      '戦士の長剣 → グール：20（AC12）命中、7ダメージ（斬撃6、火1・半減）、グールを倒した',
    ]);
  });

  it('tells of something that goes off later being handled, thrown and going off, and of water it freezes', () => {
    const spell = 'freezing-sphere';
    const handled = (does: Extract<Beat, { is: 'charge' }>['does'], to?: string): Beat => ({
      is: 'charge',
      who: 'c',
      spell,
      does,
      ...(to ? { to } : {}),
    });
    const lines = [handled('kept'), handled('given', 'f'), handled('falls')].flatMap((beat) => told(beat));
    expect(lines).toEqual([
      '神官は凍える球を手元に残した',
      '神官が凍える球を戦士に手渡した',
      '神官の手から凍える球が落ちた',
    ]);
    const burst = { is: 'use', who: 'c', name: spell, spell, as: 'action', charge: 'bursts' } as const;
    expect(told({ ...burst, targets: [] })).toEqual(['神官の凍える球が爆発した']);
    expect(told({ ...burst, targets: ['g', 's'] })).toEqual(['神官の凍える球が爆発した → グール、スケルトン']);
    expect(told({ is: 'icesOver', who: 'c', spell, whom: [] })).toEqual(['神官の凍える球で水が凍った']);
    expect(told({ is: 'icesOver', who: 'c', spell, whom: ['g'] })).toEqual([
      '神官の凍える球で水が凍り、グールが氷に閉じ込められた',
    ]);
  });

  it('tells a miss, a blow that could not have gone better, and a spell by its rolls', () => {
    expect(told(struck({ hit: false, roll: roll(5) }))).toEqual(['戦士の長剣 → グール：5（AC12）外れ']);
    expect(told(struck({ crit: true }))[0]).toContain('クリティカル');
    const bolt = { who: 'c', name: 'guiding-bolt' };
    const cast: Beat = {
      is: 'use',
      as: 'action',
      targets: ['g'],
      spell: 'guiding-bolt',
      ...bolt,
      name: 'Guiding Bolt',
    };
    expect(told(cast, struck(bolt))).toHaveLength(1);
    expect(told(cast, struck(bolt))[0]).toMatch(/^神官の[^A-Za-z-]+ → グール：20（AC12）命中$/);
  });

  it('names everybody a spell reaches, and whose harm is whose', () => {
    const save = (who: string, made: boolean): Beat => ({
      is: 'save',
      who,
      name: 'fireball',
      ability: 'dex',
      dc: 13,
      roll: roll(made ? 18 : 4),
      made,
    });
    const [line] = told(
      { is: 'use', who: 'c', name: 'Fireball', as: 'action', targets: ['g', 's'], spell: 'fireball' },
      save('g', true),
      hurt('g', { type: 'fire', amount: 10 }),
      save('s', false),
      hurt('s', { type: 'fire', amount: 20, as: 'twice' })
    );
    expect(line).toBe(
      '神官の火球 → グール、スケルトン、グールは敏捷力セーヴ18で成功（難易度13）、グールに10ダメージ（火10）、' +
        'スケルトンは敏捷力セーヴ4で失敗（難易度13）、スケルトンに20ダメージ（火20・2倍）'
    );
  });

  it('tells the end of a hero otherwise than a foe’s, and a death save by its face', () => {
    expect(told(struck({ target: 'f', who: 'g' }), { is: 'down', who: 'f' })[0]).toContain('戦士が倒れた');
    expect(told(struck({ target: 'f', who: 'g' }), { is: 'dead', who: 'f' })[0]).toContain('戦士が死亡した');
    expect(told({ is: 'deathSave', who: 'f', saved: 1, failed: 0, made: true, roll: roll(12) })).toEqual([
      '戦士の死亡セーヴ 12（成功1・失敗0）',
    ]);
    expect(told({ is: 'deathSave', who: 'f', saved: 1, failed: 2, made: false })).toEqual([
      '戦士の死亡セーヴに失敗が付いた（成功1・失敗2）',
    ]);
  });

  it('tells what a die was rolled again by, and what it had come up as', () => {
    const again = { by: 'Heroic Inspiration', from: 3 };
    expect(told(struck({ roll: { ...roll(20), again } }))[0]).toBe(
      '戦士の長剣 → グール：20（AC12）命中、英雄的ひらめきで出目3を振り直し'
    );
    const save = { who: 'f', name: 'x', ability: 'wis', dc: 12, made: true } as const;
    expect(told({ is: 'save', ...save, roll: { ...roll(14), again: { by: 'Luck', from: 1 } } })[0]).toBe(
      '戦士は判断力セーヴ14で成功（難易度12）、幸運で出目1を振り直し'
    );
    expect(told({ is: 'deathSave', who: 'f', saved: 1, failed: 0, made: true, roll: { ...roll(12), again } })).toEqual([
      '戦士の死亡セーヴ 12（成功1・失敗0）、英雄的ひらめきで出目3を振り直し',
    ]);
  });

  it('tells of a die thrown again that is not the d20, on a roll and by itself', () => {
    const aids = [{ by: 'Heroic Inspiration', from: 1, die: { sides: 4, to: 3 } }];
    expect(told(struck({ roll: { ...roll(20), aids } }))[0]).toBe(
      '戦士の長剣 → グール：20（AC12）命中、英雄的ひらめきでd4の出目1を振り直して3に'
    );
    expect(told({ is: 'rerolls', who: 'f', by: 'Heroic Inspiration', sides: 8, from: 1, to: 6 })).toEqual([
      '戦士は英雄的ひらめきでd8の出目1を振り直し、6にした',
    ]);
  });

  it('tells what a roll was made with advantage by', () => {
    const aids = [{ by: 'Inspiration', eased: true as const }];
    expect(told(struck({ roll: { ...roll(20), aids } }))[0]).toBe(
      '戦士の長剣 → グール：20（AC12）命中、ひらめきで有利に'
    );
  });

  it('tells an ability check rolled as a save is as a check', () => {
    const check = (made: boolean): Beat => ({
      is: 'save',
      who: 'c',
      name: 'dispel-magic',
      ability: 'wis',
      dc: 15,
      roll: roll(made ? 16 : 9),
      made,
      check: true,
    });
    expect(told(check(true))).toEqual(['神官は判断力判定16で成功（難易度15）']);
    expect(told(check(false))).toEqual(['神官は判断力判定9で失敗（難易度15）']);
  });

  it('tells a contest of checks by the totals of both, the one who wins a tie being the one who rolled second', () => {
    const contest = (total: number): Beat => ({
      is: 'save',
      who: 'g',
      name: 'telekinesis',
      ability: 'str',
      dc: 14,
      roll: roll(total),
      made: total >= 14,
      check: true,
      contest: { by: 'c', roll: roll(14) },
    });
    expect([...told(contest(14)), ...told(contest(13))]).toEqual([
      'グールは筋力判定14で神官の判定14を退けた',
      'グールは筋力判定13で神官の判定14に負けた',
    ]);
  });

  it('tells whether a scroll could be read, and what came of one that was', () => {
    const name = 'spell-scroll/fireball';
    const tried = (made: boolean): Beat => ({
      is: 'save',
      who: 'c',
      name,
      ability: 'int',
      dc: 13,
      roll: roll(made ? 15 : 8),
      made,
    });
    const read: Beat = { is: 'use', who: 'c', name, as: 'action', targets: ['g'] };
    expect(told(read, tried(false))).toEqual([
      '神官の火球の巻物 → グール、神官は火球の巻物を8で読み取れず、巻物は崩れた（難易度13）',
    ]);
    expect(told(read, tried(true))[0]).toContain('神官は火球の巻物を15で読み取った（難易度13）');
  });

  it('tells of a trap noticed, seen to, and gone off with what came of it', () => {
    const beats: Beat[] = [
      { is: 'spotted', who: 'f', name: 'snare-pit', cells: [3] },
      { is: 'disarm', who: 'f', name: 'snare-pit', made: true },
      { is: 'disarm', who: 'f', name: 'snare-net', dc: 15, roll: roll(17), made: true },
      { is: 'disarm', who: 'f', name: 'snare-needle', dc: 15, roll: roll(4), made: false },
      { is: 'sprung', who: 'f', name: 'snare-needle', at: 3, cells: [3] },
      hurt('f', { type: 'poison', amount: 6 }),
      struck({ who: 'c', target: 'c', name: 'snare-darts', roll: roll(11), hit: false }),
    ];
    expect(told(...beats)).toEqual([
      '戦士が罠「落とし穴」に気づいた',
      '戦士が罠「落とし穴」を外した',
      '戦士が罠「落ちてくる網」を17で外した（難易度15）',
      '戦士は罠「毒針」を4で外しそこねた（難易度15）',
      '戦士が罠「毒針」にかかった、戦士に6ダメージ（毒6）',
      '毒矢の罠 → 神官：11（AC12）外れ',
    ]);
  });

  it('tells of something dreadful showing itself, to whom, and what came of it', () => {
    expect(
      told(
        { is: 'beholds', who: 'c', name: 'apparition', at: 0, whom: ['c', 'g'] },
        { is: 'condition', who: 'c', name: 'apparition', condition: 'frightened', on: true }
      )
    ).toEqual(['神官、グールは棺から現れた幻影を目の当たりにした、神官に「恐怖」']);
  });

  it('tells of a lock picked, or not, with what it took', () => {
    const tried = (total: number): Beat => ({
      is: 'unlock',
      who: 'f',
      dc: 15,
      roll: roll(total),
      made: total >= 15,
      cells: [3],
    });
    expect(told(tried(17), tried(4))).toEqual([
      '戦士が扉の錠を17で開けた（難易度15）',
      '戦士は扉の錠を4で開けそこねた（難易度15）',
    ]);
  });

  it('tells of a charge that stayed in a thing, and of nothing where it was spent', () => {
    const cast = (isSpared: boolean): Beat => ({ is: 'spares', who: 'f', name: 'Second Wind', face: 6, isSpared });
    expect(told(cast(true))).toEqual(['戦士は息を整えるのチャージを減らさずに済んだ']);
    expect(told(cast(false)).join('')).toBe('');
    const aid = (spared: boolean) => ({ by: 'Second Wind', comes: true as const, ...(spared ? { spared } : {}) });
    const save = (spared: boolean): Beat => ({
      is: 'save',
      who: 'f',
      name: 'x',
      ability: 'wis',
      dc: 12,
      made: true,
      roll: { ...roll(14), aids: [aid(spared)] },
    });
    expect([...told(save(true)), ...told(save(false))]).toEqual([
      '戦士は判断力セーヴ14で成功（難易度12）、息を整えるで成功に（チャージは減らない）',
      '戦士は判断力セーヴ14で成功（難易度12）、息を整えるで成功に',
    ]);
  });

  it('tells of a keg lit and gone up with whom it caught, and of no trap', () => {
    const beats: Beat[] = [
      { is: 'use', who: 'f', name: 'light-keg', as: 'action', targets: [], aim: 4, types: ['fire'] },
      { is: 'sprung', who: 'f', name: 'snare-keg', at: 4, cells: [3, 4, 5] },
      hurt('c', { type: 'fire', amount: 6 }),
      { is: 'sprung', who: 'f', name: 'snare-keg', at: 6, cells: [5, 6, 7] },
    ];
    expect(told(...beats)).toEqual([
      '戦士が火薬の樽に火をつけた',
      '火薬の樽が爆発した、神官に6ダメージ（火6）',
      '火薬の樽が爆発した',
    ]);
  });

  it('tells of a spring drunk of, and of a shrine with what its omen does', () => {
    const at = (name: string): Beat => ({ is: 'use', who: 'f', name, as: 'action', targets: ['f'] });
    const healed = (who: string): Beat => ({ is: 'heal', who, by: 'f', name: 'holy-spring', amount: 7, hp: 9 });
    const under = (name: string, on = true): Beat => ({ is: 'boon', who: 'f', name, on });
    expect(
      told(
        at('holy-spring'),
        healed('f'),
        healed('c'),
        at('old-shrine'),
        under('omen-might'),
        at('old-shrine'),
        under('omen-weariness'),
        at('old-shrine'),
        { ...hurt('f', { type: 'necrotic', amount: 5 }), name: 'omen-toll' } as Beat,
        at('old-shrine'),
        { ...healed('f'), name: 'omen-mend' } as Beat
      )
    ).toEqual([
      '戦士が泉の水を汲んだ、戦士のHPが7回復、神官のHPが7回復',
      '戦士が祠に祈った、「力の加護」を受けた（命中とセーヴ+1d4）',
      '戦士が祠に祈った、「重い足の呪い」を受けた（移動0.5倍）',
      '戦士が祠に祈った、「命を削る呪い」で5ダメージ（壊死5）',
      '戦士が祠に祈った、「癒しの加護」で戦士のHPが7回復',
    ]);
    expect(told(under('omen-might', false), under('bless'))).toEqual(['']);
  });

  it('says nothing of what is seen on the table, or of a power that has not come back', () => {
    expect(
      told(
        { is: 'turn', who: 'f', round: 1 },
        { is: 'walk', who: 'f', way: [1, 2], feet: 5, how: 'walk' },
        { is: 'open', who: 'f', cell: 2 },
        { is: 'recharge', who: 'g', name: 'Bite', face: 2, ready: false }
      )
    ).toEqual(['', '', '', '']);
  });

  it('tells what wore off as a turn began, though the turn itself goes untold', () => {
    const over: Beat = { is: 'condition', who: 'f', name: 'hold-person', condition: 'paralyzed', on: false };
    expect(told({ is: 'turn', who: 'f', round: 2 }, over)).toEqual(['戦士の「麻痺」が解けた']);
  });

  it('tells how high one is held up, of its coming down and falling, and of one gone for good', () => {
    expect(
      told({ is: 'rise', who: 'f', up: 20 })
        .concat(told({ is: 'rise', who: 'f', up: 0 }), told({ is: 'fall', who: 'f', feet: 30 }))
        .concat(told({ is: 'away', who: 'f' }))
    ).toEqual(['戦士は高さ20フィートにいる', '戦士は地面に下りた', '戦士は30フィート落ちた', '戦士は戻ってこなかった']);
  });

  it('tells how far one climbs out of a pit or down into one, and that it is out of it or at the bottom', () => {
    const climb = { is: 'climb', who: 'f', feet: 10 } as const;
    expect([
      ...told({ ...climb, left: 5 }),
      ...told({ ...climb, left: 0 }),
      ...told({ ...climb, left: 20, down: true }),
      ...told({ ...climb, left: 0, down: true }),
    ]).toEqual([
      '戦士は穴を10フィート登った（残り5フィート）',
      '戦士は穴からはい上がった',
      '戦士は穴を10フィート降りた（底まで20フィート）',
      '戦士は穴の底に降りた',
    ]);
  });

  it('tells of a weapon pulled out of hand, of one lost in a drop, and of one picked up again', () => {
    expect(
      told({ is: 'disarmed', who: 'f', name: 'Bite', at: 3 })
        .concat(told({ is: 'disarmed', who: 'f', name: 'Bite', at: 3, lost: true }))
        .concat(told({ is: 'pickUp', who: 'f', name: 'Bite' }))
    ).toEqual(['戦士のかみつきが手を離れて落ちた', '戦士のかみつきが手を離れ、穴に落ちた', '戦士はかみつきを拾った']);
  });

  it.each(SUPPORTED_LANGS)('has words for all there is to tell in %s', (lang) => {
    const t = createSyncTranslate(lang);
    const kinds: Beat[] = [
      struck(),
      struck({ hit: false }),
      struck({ crit: true }),
      hurt('s', { type: 'fire', amount: 1 }, { type: 'cold', amount: 1, as: 'half' }),
      hurt('s', { type: 'acid', amount: 0, as: 'none' }, { type: 'cold', amount: 1, as: 'twice' }),
      { is: 'use', who: 'f', name: 'Action Surge', as: 'bonus', targets: [] },
      { is: 'use', who: 'f', name: 'Help', as: 'bonus', targets: ['c'] },
      { is: 'heal', who: 'f', name: '', amount: 4, hp: 5 },
      { is: 'shielded', who: 'f', amount: 5, tempHp: 5 },
      { is: 'save', who: 'f', name: '', ability: 'con', dc: 10, roll: roll(3), made: false },
      { is: 'save', who: 'f', name: '', ability: 'con', dc: 10, roll: roll(13), made: true },
      ...[{ adds: 4 }, { adds: -3, who: 'c' }, { from: 2 }, { from: 2, turned: true as const }, { comes: true }].map(
        (aid): Beat => ({
          is: 'save',
          who: 'g',
          name: '',
          ability: 'con',
          dc: 10,
          roll: { ...roll(3), aids: [{ by: 'Legendary Resistance', ...aid }] },
          made: true,
          chosen: true,
        })
      ),
      ...[true, false].map((made): Beat => ({
        is: 'save',
        who: 'g',
        name: '',
        ability: 'str',
        dc: 10,
        roll: roll(10),
        made,
        check: true,
        contest: { by: 'c', roll: roll(10) },
      })),
      { is: 'condition', who: 'f', name: '', condition: 'prone', on: true },
      { is: 'condition', who: 'f', name: '', condition: 'prone', on: false },
      ...(['down', 'dead', 'up', 'steady', 'gone', 'back', 'away'] as const).map((is): Beat => ({ is, who: 'f' })),
      { is: 'rise', who: 'f', up: 20 },
      { is: 'rise', who: 'f', up: 0 },
      { is: 'fall', who: 'f', feet: 30 },
      { is: 'disarmed', who: 'f', name: 'Bite', at: 3 },
      { is: 'disarmed', who: 'f', name: 'Bite', at: 3, lost: true },
      { is: 'pickUp', who: 'f', name: 'Bite' },
      ...[{}, { ruined: true as const }, { unsure: true as const }].map((how): Beat => ({
        is: 'corrode',
        who: 'f',
        name: 'Bite',
        what: 'shield',
        less: 1,
        ...how,
      })),
      ...['f', 'g'].map((whom): Beat => ({ is: 'mend', who: 'f', whom, name: 'mending', what: 'armour' })),
      { is: 'dead', who: 'g' },
      { is: 'deathSave', who: 'f', saved: 1, failed: 0, made: true, roll: roll(12) },
      { is: 'deathSave', who: 'f', saved: 1, failed: 2, made: false },
      { is: 'recharge', who: 'g', name: 'Bite', face: 6, ready: true },
      { is: 'hide', who: 'g', total: 15 },
      { is: 'lose', who: 'c', spell: 'bless' },
      ...(['now', 'later', 'never'] as const).map((comes): Beat => ({
        is: 'slowCast',
        who: 'c',
        spell: 'bless',
        face: 11,
        sides: 20,
        comes,
      })),
      ...[1, 2].map((count): Beat => ({ is: 'thingBack', who: 'g', name: 'Tendril', count })),
      { is: 'alight', who: 'c', spell: 'web', cells: [] },
      ...[tieIdOf('f', { from: 'g', name: 'Web' }), 'had:g|Tendril|1', 'had:g|Magic Rope'].map((who): Beat => ({
        is: 'alight',
        who,
        cells: [],
      })),
      { is: 'hurt', who: 'f', name: 'burning', amount: 2, parts: [{ type: 'fire', amount: 2 }], hp: 3, tempHp: 0 },
      { is: 'finish', who: 'c', spell: 'bless' },
      { is: 'finish', who: 'c', spell: 'bless', wasted: true },
    ];
    for (const beat of kinds) {
      const line = decodeI18nMessage(taleOf({ head: beat, then: [] }, names), t);
      expect(line, JSON.stringify(beat)).not.toBe('');
      expect(line).not.toMatch(/feature\.|@i18n|\{\{|undefined/);
    }
  });
  it('tells of those a spell calls up, each kind once with how many of it came', () => {
    const summon = (as: string, id: string, name: string): Beat => ({
      is: 'summon',
      who: 'c',
      as,
      called: { id },
      name,
      at: 0,
      spell: 'conjure-animals',
      initiative: 10,
    });
    const use: Beat = {
      is: 'use',
      who: 'c',
      name: 'Conjure Animals',
      as: 'action',
      targets: [],
      spell: 'conjure-animals',
    };
    const [line] = told(
      use,
      summon('w1', 'wolf', 'Wolf'),
      summon('w2', 'wolf', 'Wolf'),
      summon('b', 'brown-bear', 'Brown Bear')
    );
    const { words } = names;
    const said = (text: string): string => decodeI18nMessage(text, createSyncTranslate('ja'));
    expect(line).toContain(`${said(words.creature({ id: 'wolf', name: 'Wolf' }))}が2体現れた`);
    expect(line).toContain(`${said(words.creature({ id: 'brown-bear', name: 'Brown Bear' }))}が現れた`);
    expect(line.match(/現れた/g)).toHaveLength(2);
  });

  it('tells of one called up going or turning on its caster, and of a shape taken and given back', () => {
    const bear = decodeI18nMessage(
      names.words.creature({ id: 'brown-bear', name: 'Brown Bear' }),
      createSyncTranslate('ja')
    );
    expect(told({ is: 'vanish', who: 's' })).toEqual(['スケルトンは消え去った']);
    expect(told({ is: 'turnOn', who: 's' })).toEqual(['スケルトンは支配を離れ、呼び出した者に牙をむいた']);
    const drawn = (does: 'attacks' | 'helps' | 'leaves') => told({ is: 'gated', who: 'g', by: 'c', does })[0];
    expect([drawn('attacks'), drawn('helps'), drawn('leaves')]).toEqual([
      'グールは、引き寄せた神官に牙をむいた',
      'グールは神官に力を貸すことにした',
      'グールは手を貸さずに立ち去った',
    ]);
    const zombie = { is: 'summon', who: 'c', as: 'z', called: { id: 'zombie' }, name: 'Zombie', at: 0 } as const;
    const rises = { from: 'g', as: 'body' as const };
    expect(told({ ...zombie, spell: 'finger-of-death', initiative: 9, rises, wakes: true })).toEqual([
      'グールの亡骸がゾンビとなって起き上がった',
    ]);
    expect(
      told({ is: 'shape', who: 'f', name: 'polymorph', into: 'brown-bear', called: 'Brown Bear', by: 'c' })
    ).toEqual([`戦士は${bear}に姿を変えた`]);
    expect(told({ is: 'shape', who: 'f', name: 'polymorph', into: null })).toEqual(['戦士は元の姿に戻った']);
  });

  it('tells of the way a caster points those a spell compels, and of one compelled that way', () => {
    const spell = told({ is: 'steer', who: 'c', name: 'compulsion', heading: -45 });
    expect(spell).toEqual([expect.stringMatching(/^神官が.+で北東を指した$/)]);
    expect(told({ is: 'compelled', who: 's', from: 'c', name: 'compulsion', heading: 90 })).toEqual([
      expect.stringMatching(/^スケルトンは.+で南へ動かされる$/),
    ]);
  });

  it('tells of one frightened into fleeing from whoever frightened it', () => {
    expect(told({ is: 'flee', who: 's', from: 'f', name: 'fear' })).toEqual(['スケルトンは戦士を恐れて逃げ出す']);
  });

  it('tells what one of the party readies and for what, and of a foe only that it is ready', () => {
    const ready = (who: string, on: 'near' | 'attacks' | 'casts') => told({ is: 'poise', who, on, name: 'Longsword' });
    expect([ready('f', 'near'), ready('f', 'attacks'), ready('f', 'casts'), ready('s', 'near')]).toEqual([
      ['戦士は身構えた（敵が近づいたら長剣）'],
      ['戦士は身構えた（敵が攻撃したら長剣）'],
      ['戦士は身構えた（敵が呪文を唱えたら長剣）'],
      ['スケルトンは身構えた'],
    ]);
  });

  it('tells of one changing places with an ally in the order everybody acts in', () => {
    expect(told({ is: 'swap', who: 'f', with: 'c' })).toEqual(['戦士は神官と行動順を入れ替えた']);
  });

  it('tells of one obeying the word it is commanded with, and of the spell lost on one that cannot', () => {
    const word = (word: 'approach' | 'drop' | 'flee' | 'grovel' | 'halt', lost?: boolean) =>
      told({ is: 'obey', who: 's', from: 'f', name: 'command', word, ...(lost ? { lost } : {}) });
    expect([word('approach'), word('drop'), word('flee'), word('grovel'), word('halt'), word('drop', true)]).toEqual([
      ['スケルトンは「命令」に従い、戦士へ近づく'],
      ['スケルトンは「命令」に従い、持っている武器を落とす'],
      ['スケルトンは「命令」に従い、戦士から逃げる'],
      ['スケルトンは「命令」に従い、ひれ伏す'],
      ['スケルトンは「命令」に従い、立ち止まる'],
      ['スケルトンは「命令」の言葉に従えず、呪文が解けた'],
    ]);
  });

  it('tells of one wavering under a curse, and of one getting back what was taken of its most hit points', () => {
    const waver = (does: 'nothing' | 'dodge') => told({ is: 'waver', who: 's', name: 'bestow-curse', does });
    expect([waver('nothing'), waver('dodge')]).toEqual([
      ['スケルトンは「呪いを授ける」のため、アクションを無駄にする'],
      ['スケルトンは「呪いを授ける」のため、回避しか取れない'],
    ]);
    expect(told({ is: 'restored', who: 'f', name: 'greater-restoration', amount: 7 })).toEqual([
      '戦士の最大HPが上位の回復で7戻った',
    ]);
  });

  it('tells of what somebody has corroding, ruined by it, and mended, and leaves the sheet of one’s own to its owner', () => {
    const own = { is: 'corrode', who: 'f', name: 'Bite', what: 'armour', less: 1 } as const;
    const mended = { is: 'mend', whom: 'f', name: 'mending', what: 'shield' } as const;
    expect(
      told({ ...own, less: 2 })
        .concat(told({ ...own, what: 'weapon', item: 'Longsword', less: 5, ruined: true }))
        .concat(told({ ...own, unsure: true }))
        .concat(told({ ...mended, who: 's' }), told({ ...mended, who: 'f', what: 'weapon', item: 'Longsword' }))
    ).toEqual([
      '戦士の鎧が「かみつき」で腐食した（−2）',
      '戦士の長剣が「かみつき」で腐食し、使い物にならなくなった',
      '戦士の鎧が「かみつき」にさらされた。魔法のかかっていない品なら腐食するので、シートの値を1下げる',
      'スケルトンは「修繕」で戦士の盾を元どおりに直した',
      '戦士は「修繕」で自分の長剣を元どおりに直した',
    ]);
  });

  it('tells of one readying a spell in place of another for the day', () => {
    expect(told({ is: 'readied', who: 'f', spell: 'greater-restoration', instead: 'bestow-curse' })).toEqual([
      '戦士は今日、「呪いを授ける」の代わりに「上位の回復」を準備した',
    ]);
  });

  it('tells of one who fails to shake something off for good', () => {
    expect(told({ is: 'settled', who: 's', name: 'contagion' })).toEqual([
      'スケルトンは疫病を振り払えなかった。もうセーヴでは終わらない',
    ]);
  });

  it('tells of one drawn along by a song', () => {
    expect(told({ is: 'drawn', who: 's', from: 'f', name: 'Luring Song' })).toEqual([
      'スケルトンは誘いの歌に引かれて戦士へ近づく',
    ]);
  });

  it('tells of one who regains no hit points for what is on it', () => {
    expect(told({ is: 'unhealed', who: 's', name: 'chill-touch' })).toEqual([
      'スケルトンは冷たい手のためHPを回復できない',
    ]);
  });

  it('tells of one holding on where the damage would have felled it', () => {
    expect(told({ is: 'endures', who: 's', name: 'Relentless', hp: 1 })).toEqual([
      'スケルトンは不屈によりHP1で踏みとどまった',
    ]);
  });

  it('tells of heads and limbs cut off, and of those that grow', () => {
    expect([
      ...told({ is: 'headLost', who: 's', count: 1, left: 4 }),
      ...told({ is: 'headsGrown', who: 's', count: 2, left: 6 }),
      ...told({ is: 'limbLost', who: 's', count: 1 }),
      ...told({ is: 'limbsGrown', who: 's', count: 2 }),
    ]).toEqual([
      'スケルトンの頭が1つ落ちた（残り4）',
      'スケルトンの頭が2つ生えた（6つになった）',
      'スケルトンの手足が1本切り落とされた',
      'スケルトンの失った手足が生えた',
    ]);
  });

  it('tells of a spell that does nothing to one, turned aside or sent back at its caster by the die its hide throws', () => {
    const bolt = { is: 'unmoved', who: 's', name: 'fire-bolt' } as const;
    expect([
      ...told(bolt),
      ...told({ ...bolt, hide: { face: 3 } }),
      ...told({ ...bolt, hide: { face: 6, to: 'f' } }),
      ...told({ is: 'saveSure', who: 's', name: 'fireball', ability: 'dex' }),
    ]).toEqual([
      'スケルトンには炎の矢が効かない',
      'スケルトンの甲殻が炎の矢を受けつけない（1d6：3）',
      'スケルトンの甲殻が炎の矢を戦士へはね返した（1d6：6）',
      'スケルトンは火球への敏捷力セーヴに必ず成功する',
    ]);
  });

  it('tells of one that lets its saves fail, and rolls them again', () => {
    expect([
      ...told({ is: 'yields', who: 'f', name: 'command', ability: 'wis' }),
      ...told({ is: 'resists', who: 'f', not: true }),
      ...told({ is: 'resists', who: 'f', not: false }),
    ]).toEqual([
      '戦士は命令への判断力セーヴにわざと失敗する',
      '戦士は次の手番まで、セーヴにわざと失敗する',
      '戦士は、またセーヴで抵抗する',
    ]);
  });

  it('tells of one urged to be done with the fight, and whether it heeds that', () => {
    const urged = { is: 'urged', who: 's', by: 'f' } as const;
    expect([
      ...told({ ...urged, to: 'leave', heeds: true }),
      ...told({ ...urged, to: 'stop', heeds: true }),
      ...told({ ...urged, to: 'stop', heeds: false }),
    ]).toEqual([
      'スケルトンは戦士の言葉を受け入れ、戦いから去ろうとする',
      'スケルトンは戦士の言葉を受け入れ、戦うのをやめる',
      'スケルトンは戦士の言葉に耳を貸さない',
    ]);
  });

  it('tells of the orb of a spell leaping on from one it struck to another', () => {
    expect(told({ is: 'leap', who: 's', from: 'f', name: 'chromatic-orb' })).toEqual([
      '彩りの球が戦士からスケルトンへ跳ねる',
    ]);
  });

  it('tells by its die whether a spell cast slowed comes now, later or never, and of one begun finished or wasted', () => {
    const missile = decodeI18nMessage(names.words.doing('magic-missile'), createSyncTranslate('ja'));
    const slowly = (comes: 'now' | 'later' | 'never', face: number, sides: number): Beat => ({
      is: 'slowCast',
      who: 'c',
      spell: 'magic-missile',
      face,
      sides,
      comes,
    });
    expect([
      ...told(slowly('now', 10, 20)),
      ...told(slowly('later', 11, 20)),
      ...told(slowly('now', 26, 100)),
      ...told(slowly('never', 25, 100)),
      ...told({ is: 'finish', who: 'c', spell: 'magic-missile' }),
      ...told({ is: 'finish', who: 'c', spell: 'magic-missile', wasted: true }),
    ]).toEqual([
      `神官は遅くなっているが（d20=10）、${missile}はすぐに効く`,
      `神官は遅くなっている（d20=11）。${missile}は次の手番まで効かない`,
      `神官は遅くなっているが（d100=26）、${missile}はすぐに効く`,
      `神官は身振りが遅れた（d100=25）。${missile}は失敗した`,
      `神官は${missile}を唱え終えた`,
      `神官は${missile}を唱え終えられず、呪文は無駄になった`,
    ]);
  });

  it('tells how far a cloud a spell left drifts', () => {
    const cloud = decodeI18nMessage(names.words.doing('cloudkill'), createSyncTranslate('ja'));
    expect(told({ is: 'drift', who: 'c', spell: 'cloudkill', feet: 10 })).toEqual([`神官の${cloud}が10フィート流れた`]);
    expect(told({ is: 'stage', who: 'c', spell: 'cloudkill', turn: 3 })).toEqual([`神官の${cloud}が3手番目に入った`]);
  });

  it('tells the colours of the rays a die picked to strike one', () => {
    expect([
      ...told({ is: 'ray', who: 'f', colours: ['indigo'] }),
      ...told({ is: 'ray', who: 'f', colours: ['red', 'violet'] }),
    ]).toEqual(['戦士に藍の光線', '戦士に赤、紫の光線2本']);
  });

  it('tells of what a spell left going once it has done all it may', () => {
    const guardian = decodeI18nMessage(names.words.doing('guardian-of-faith'), createSyncTranslate('ja'));
    expect(told({ is: 'fade', who: 'c', spell: 'guardian-of-faith' })).toEqual([`神官の${guardian}が消え去った`]);
  });

  it('tells who has made out that something is but an illusion', () => {
    const image = decodeI18nMessage(names.words.doing('silent-image'), createSyncTranslate('ja'));
    expect(told({ is: 'madeOut', who: 'f', spell: 'silent-image' })).toEqual([`戦士は「${image}」が幻だと見破った`]);
  });

  it('names a section of a wall by its wall and its place along it, and tells what it took and that it broke', () => {
    const ice = decodeI18nMessage(names.words.doing('wall-of-ice'), createSyncTranslate('ja'));
    const id = sectionIdOf('wall-of-ice', 3, 1);
    const section = (over: Partial<Extract<Beat, { is: 'struck' }>> = {}): Beat => ({
      is: 'struck',
      who: id,
      by: 'f',
      name: 'Longsword',
      amount: 6,
      parts: [{ type: 'slashing', amount: 6 }],
      hp: 24,
      broken: false,
      ...over,
    });
    expect(told(struck({ target: id }), section())).toEqual([
      `戦士の長剣 → ${ice}（区画2）：20（AC12）命中、6ダメージ（斬撃6）`,
    ]);
    expect(
      told(
        { is: 'use', who: 'c', name: 'fireball', as: 'action', targets: [] },
        section({ amount: 30, parts: [{ type: 'fire', amount: 30, as: 'twice' }], hp: 0, broken: true })
      )
    ).toEqual([expect.stringContaining(`${ice}（区画2）に30ダメージ（火30・2倍）、${ice}（区画2）が壊れた`)]);
  });

  it('names a wall struck whole by its spell alone, and tells which of its layers broke', () => {
    const prism = decodeI18nMessage(names.words.doing('prismatic-wall'), createSyncTranslate('ja'));
    const id = sectionIdOf('prismatic-wall', 2);
    const layer = (broken: boolean): Beat => ({
      is: 'struck',
      who: id,
      by: 'f',
      name: 'Longsword',
      amount: 30,
      parts: [{ type: 'cold', amount: 30 }],
      hp: broken ? 6 : 7,
      broken,
      layer: 'red',
    });
    expect(told(struck({ target: id }), layer(true))).toEqual([
      `戦士の長剣 → ${prism}：20（AC12）命中、30ダメージ（冷気30）、${prism}の赤の層が壊れた`,
    ]);
    expect(told(struck({ target: id }), layer(false))).toEqual([
      `戦士の長剣 → ${prism}：20（AC12）命中、30ダメージ（冷気30）`,
    ]);
  });

  it('names what holds somebody by whom it holds, and what a creature has by whose it is and which of several', () => {
    const broken = (who: string): Beat => ({
      is: 'struck',
      who,
      by: 'f',
      name: 'Longsword',
      amount: 6,
      parts: [{ type: 'slashing', amount: 6 }],
      hp: 0,
      broken: true,
    });
    const web = tieIdOf('f', { from: 'g', name: 'Web Strand' });
    expect(told(struck({ target: web }), broken(web))).toEqual([
      '戦士の長剣 → 戦士を縛る蜘蛛の糸：20（AC12）命中、6ダメージ（斬撃6）、戦士を縛る蜘蛛の糸が壊れた',
    ]);
    const tendril = 'グールの巻きひげ（2本目）';
    expect(told(broken('had:g|Tendril|1'))).toEqual([`${tendril}に6ダメージ（斬撃6）、${tendril}が壊れた`]);
    expect(told(broken('had:g|Magic Rope'))[0]).toContain('の魔法の縄が壊れた');
  });

  it('tells what a creature has growing back or whole again, and webs catching fire', () => {
    const back = (count: number, name: string): string => told({ is: 'thingBack', who: 'f', name, count })[0];
    expect(back(1, 'Magic Rope')).toBe('戦士の魔法の縄が元に戻った');
    expect(back(3, 'Tendril')).toBe('戦士の巻きひげが3本元に戻った');
    const web = tieIdOf('f', { from: 'g', name: 'Web' });
    expect(told({ is: 'alight', who: web, cells: [] })).toEqual(['戦士を縛る蜘蛛の巣に火がついた']);
    const spell = decodeI18nMessage(names.words.doing('web'), createSyncTranslate('ja'));
    expect(told({ is: 'alight', who: 'c', spell: 'web', cells: [3] })).toEqual([`${spell}に火がついた`]);
  });

  it('tells which layer of a wall broke by something done that is no harm', () => {
    const prism = decodeI18nMessage(names.words.doing('prismatic-wall'), createSyncTranslate('ja'));
    const who = sectionIdOf('prismatic-wall', 1);
    expect(told({ is: 'peel', who, by: 'c', name: 'dispel-magic', layer: 'violet' })).toEqual([
      `${prism}の紫の層が壊れた`,
    ]);
  });

  it('tells of lights a spell put up going out beyond its range, and of a spell another ends where they overlap', () => {
    const word = (id: string) => decodeI18nMessage(names.words.doing(id), createSyncTranslate('ja'));
    expect(told({ is: 'wink', who: 'c', spell: 'dancing-lights', out: 2 })).toEqual([
      `神官の${word('dancing-lights')}の光が2つ、届く所を出て消えた`,
    ]);
    expect(told({ is: 'quench', who: 'c', spell: 'light', by: 'darkness' })).toEqual([
      `神官の${word('light')}が${word('darkness')}に打ち消された`,
    ]);
  });

  it('tells what a spell takes off the harm dealt somebody', () => {
    const word = decodeI18nMessage(names.words.doing('resistance'), createSyncTranslate('ja'));
    expect(told({ is: 'dulled', who: 'c', name: 'resistance', by: 3, thrown: [] })).toEqual([
      `神官の受けるダメージが${word}で3減った`,
    ]);
  });

  it('tells how far a caster moves what its spell left', () => {
    const beam = decodeI18nMessage(names.words.doing('moonbeam'), createSyncTranslate('ja'));
    expect(told({ is: 'shift', who: 'c', spell: 'moonbeam', feet: 30 })).toEqual([`神官が${beam}を30フィート動かした`]);
  });

  it('tells what goes on harming somebody as it comes on, as it deals its harm, and as it is over', () => {
    const lost: Beat = {
      is: 'hurt',
      who: 'f',
      by: 'g',
      name: 'Infernal Glaive',
      amount: 6,
      parts: [{ type: 'necrotic', amount: 6 }],
      hp: 20,
      tempHp: 0,
      loss: true,
    };
    expect(told({ is: 'festers', who: 'f', name: 'Infernal Glaive', on: true }, lost)).toEqual([
      expect.stringMatching(/^戦士は「.+」に傷つけられ続ける、.*HPを6失った$/),
    ]);
    expect(told({ is: 'festers', who: 'f', name: 'Infernal Glaive', on: false })).toEqual([
      expect.stringMatching(/^戦士は「.+」に傷つけられなくなった$/),
    ]);
  });

  it('tells what is taken of the most hit points somebody has', () => {
    expect(told({ is: 'sapped', who: 'f', name: 'Life Drain', amount: 9, maxHp: 11 })).toEqual([
      '戦士の最大HPが9減った',
    ]);
  });

  it('tells of a curse or a disease as one is caught and as it is over, and of what a curse makes of one', () => {
    const ill = (name: string, ails: 'curse' | 'disease') => ({ is: 'boon', who: 'f', name, ails }) as const;
    const rot = ill('Rotting Fist', 'curse');
    const bite = ill('Bite', 'disease');
    const each = (...beats: Beat[]) => beats.flatMap((beat) => told(beat));
    expect(each({ ...rot, on: true }, { ...rot, on: false }, { ...bite, on: true }, { ...bite, on: false })).toEqual([
      expect.stringMatching(/^戦士は「.+」で呪われた$/),
      expect.stringMatching(/^戦士の「.+」の呪いが解けた$/),
      expect.stringMatching(/^戦士は「.+」で病気にかかった$/),
      expect.stringMatching(/^戦士の「.+」の病気が治った$/),
    ]);
    const turned = { is: 'sway', who: 'f', by: 'g', turned: true } as const;
    expect(each({ ...turned, on: true }, { ...turned, on: false })).toEqual([
      '戦士は呪いに心まで呑まれ、敵の側につく',
      '戦士は呪いから解き放たれ、我に返った',
    ]);
  });

  it('tells how a sickness goes on, stage by stage, and of filth waded into as no trap that went off', () => {
    const goes = { is: 'sickness', who: 'f', name: 'Sewer Plague' } as const;
    const fever = { ...goes, name: 'Cackle Fever' };
    expect([
      ...told({ is: 'sprung', who: 'f', name: 'snare-filth', at: 3, cells: [3] }),
      ...told({ ...goes, stage: 'shows' }),
      ...told({ ...goes, name: 'Sight Rot', stage: 'worse', by: 2 }),
      ...told({ ...fever, stage: 'eases', by: 9 }),
      ...told({ ...fever, stage: 'fought', by: 2 }),
      ...told({ ...goes, name: 'Sight Rot', stage: 'soothed', by: 1 }),
      ...told({ ...goes, stage: 'rested' }),
    ]).toEqual([
      '戦士が病のついた汚物に踏み込んだ',
      '戦士に「下水熱」の症状が出た',
      '戦士の「目腐れ病」が進んだ（攻撃と、目を使う能力判定に−2）',
      '戦士の「笑い熱」が軽くなった（セーヴの難易度は9になった）',
      '戦士は「笑い熱」を押し返した（成功2回、3回で治る）',
      '戦士の目に薬を塗った（1回目、3回で治る）',
      '戦士は3日間休み通した。24時間、「下水熱」と戦うセーヴが有利になる',
    ]);
  });

  it('tells which madness somebody falls into by its die, and of one that goes for whoever is nearest for it', () => {
    const mad = { is: 'madness', who: 'f', name: 'Cackle Fever', face: 55 } as const;
    const lines = [
      ...told({ ...mad, kind: 'short', of: 'fury', lasts: 4 }),
      ...told({ ...mad, kind: 'indefinite', of: 'suspicion', lasts: 0 }),
      ...told({ is: 'berserk', who: 'f', on: true, name: 'Demonic Possession' }),
    ];
    expect(lines[0]).toMatch(/^戦士は「笑い熱」で狂気に陥った。d100の目は55で「.+」（4分間）。毎手番/);
    expect(lines[1]).toMatch(/^戦士は「笑い熱」で治すまで続く狂気に陥った。d100の目は55で「.+」。誰も信じられず/);
    expect(lines[2]).toMatch(/^戦士は「.+」で我を失った。敵も味方もなく、いちばん近い相手へ向かう$/);
    expect(lines.join('')).not.toContain('{{');
  });

  it('tells of the pull of a face of stone, and of a stone that rolls', () => {
    const lured = { is: 'lured', who: 'f', name: 'snare-maw' } as const;
    const rolls = { is: 'rolls', who: 't0', name: 'snare-stone', span: 2 } as const;
    expect([
      ...told({ ...lured, on: true }),
      ...told({ ...lured, on: true, goes: true }),
      ...told({ ...lured, on: false }),
      ...told({ ...rolls, way: [3], initiative: 18 }),
      ...told({ ...rolls, way: [3, 4, 5] }),
      ...told({ ...rolls, way: [5, 6], stops: true }),
      ...told({ ...rolls, way: [6] }),
    ]).toEqual([
      '戦士は石の顔の口に這い込みたくてたまらなくなった',
      '戦士は石の顔に引き寄せられて行く',
      '戦士は石の顔に引き寄せられなくなった',
      expect.stringContaining('18'),
      expect.stringContaining('10フィート'),
      expect.stringContaining('5フィート'),
      expect.stringMatching(/止ま/),
    ]);
  });

  it('tells of what is burst open by strength or struck to pieces in a while, and what it took', () => {
    const lid = { is: 'burst', who: 'f', thing: 'g' } as const;
    expect([
      ...told({ ...lid, dc: 15, roll: roll(17), made: true }),
      ...told({ ...lid, dc: 15, roll: roll(9), made: false }),
      ...told({ ...lid, rounds: 4, made: true }),
      ...told({ ...lid, rounds: 100, made: false }),
    ]).toEqual([
      '戦士がグールを力ずくで壊した（17・難易度15）',
      '戦士はグールを力ずくでは壊せなかった（9・難易度15）',
      '戦士が4ラウンドかけてグールを打ち壊した',
      '戦士は100ラウンド打ち続けたが、グールはまだ壊れない',
    ]);
  });

  it('tells what a score drops by and to, and how deep somebody is in what has levels to it', () => {
    expect(told({ is: 'lowered', who: 'f', name: 'Draining Swipe', ability: 'str', amount: 3, score: 13 })).toEqual([
      '戦士の筋力が3下がり、13になった',
    ]);
    const worn = { is: 'condition', who: 'f', name: 'Mist Form', condition: 'exhaustion' } as const;
    expect(told({ ...worn, on: true, level: 2 })).toEqual(['戦士の「消耗」が2段階になった']);
    expect(told({ ...worn, on: true })).toEqual(['戦士に「消耗」']);
    expect(told({ ...worn, on: false })).toEqual([expect.stringMatching(/^戦士.*「消耗」.*/)]);
  });

  it('tells of something that takes hold of somebody, and of its coming off', () => {
    const name = decodeI18nMessage(names.words.doing('Proboscis'), createSyncTranslate('ja'));
    const holds = { is: 'festers', who: 'f', name: 'Proboscis', clings: true } as const;
    expect(told({ ...holds, on: true })).toEqual([`戦士は「${name}」で取りつかれた`]);
    expect(told({ ...holds, on: false })).toEqual([`戦士から取りついていたものが離れた（${name}）`]);
  });

  it('tells what a wall of wind turns aside from one that is behind it', () => {
    expect(told(struck({ name: 'Longbow', hit: false, isBlown: true, far: true }))).toEqual([
      '戦士の長弓 → グール：20（AC12）風の壁に逸らされて外れ',
    ]);
  });

  it('tells what berries go from hand to hand', () => {
    const passed = { is: 'berries', who: 'c', to: 'f', count: 4 } as const;
    expect([...told({ ...passed, does: 'gives' }), ...told({ ...passed, does: 'takes' })]).toEqual([
      '神官が戦士に木の実を4個渡した',
      '神官が戦士の手から木の実を4個取った',
    ]);
  });

  it('tells who falls up where down is up, and what is made of water', () => {
    const [up, water] = ['reverse-gravity', 'control-water'].map((id) =>
      decodeI18nMessage(names.words.doing(id), createSyncTranslate('ja'))
    );
    expect(told({ is: 'upended', who: 'g', name: 'reverse-gravity', up: 100 })).toEqual([
      `グールは${up}で100フィートの高さまで上へ落ちた`,
    ]);
    expect(told({ is: 'upended', who: 'g', name: 'reverse-gravity', up: 15, ceiling: true })).toEqual([
      `グールは${up}で天井まで上へ落ちた（15フィート）`,
    ]);
    const tide = (way: string) => told({ is: 'tide', who: 'c', name: 'control-water', way });
    expect(['flood', 'part', 'redirect', 'whirlpool'].flatMap(tide)).toEqual([
      `神官の${water}で水かさが増した`,
      `神官の${water}で水が割れた`,
      `神官の${water}で水の流れる向きが変わった`,
      `神官の${water}で渦が巻いた`,
    ]);
    expect(told({ is: 'tide', who: 'c', name: 'control-water', way: 'flood', rise: 15 })).toEqual([
      `神官の${water}で水かさが15フィート増した`,
    ]);
    expect(told({ is: 'tide', who: 'c', name: 'control-water', way: 'redirect', toward: 'southWest' })).toEqual([
      `神官の${water}で水が南西へ流れ始めた`,
    ]);
  });

  it('tells how far the light of a sun blade is made to reach', () => {
    const blade = decodeI18nMessage(names.words.doing('sun-blade'), createSyncTranslate('ja'));
    expect(blade).not.toBe('sun-blade');
    expect(told({ is: 'resize', who: 'c', spell: 'sun-blade', feet: 25 })).toEqual([
      `神官の${blade}の明るい光が25フィートに届くようになった`,
    ]);
  });

  it('tells of turns spent on casting, and of whom a circle and a wave are to', () => {
    const what = { who: 'c', spell: 'magic-circle' };
    const lines = told(
      { is: 'chant', ...what, left: 9 },
      { is: 'circles', ...what, kinds: ['fiend', 'undead'] },
      { is: 'circles', ...what, kinds: ['fey'], holds: true },
      { is: 'pent', who: 'g', spell: 'magic-circle', out: true },
      { is: 'pent', who: 'g', spell: 'magic-circle' },
      { is: 'drift', who: 'c', spell: 'tsunami', feet: 50 }
    );
    expect(lines).toEqual([
      '神官は魔法の輪を唱え続けている（あと9手番）、神官の魔法の輪は悪魔、アンデッドを中へ入れない、神官の魔法の輪は妖精を外へ出さない、グールは魔法の輪の中へ入れなかった、グールは魔法の輪の外へ出られなかった、神官の津波が50フィート流れた',
    ]);
  });

  it('tells whom a shell of force shuts in, and what a ray of green leaves nothing of', () => {
    const shuts = (...whom: string[]): Beat => ({ is: 'shuts', who: 'c', spell: 'forcecage', whom });
    expect([...told(shuts('g', 's')), ...told(shuts())]).toEqual([
      '神官の力の檻がグール、スケルトンを閉じ込めた',
      '神官の力の檻が現れた',
    ]);
    const unmade = { is: 'unmade', who: 'c' } as const;
    expect([
      ...told({ ...unmade, spell: 'wall-of-force' }),
      ...told({ ...unmade, spell: 'wall-of-stone', part: true }),
      ...told({ ...unmade, thing: 's' }),
      ...told(unmade),
      ...told({ is: 'dusts', who: 'g' }),
    ]).toEqual([
      '神官は力の壁を分解した',
      '神官は石の壁の10フィート立方を分解し、通れるようにした',
      '神官はスケルトンを分解した',
      '神官はそこにあった物を10フィート立方だけ分解した',
      'グールは灰色の塵になった',
    ]);
  });

  it('tells what the dice for the duplicates of somebody came to, and of one destroyed', () => {
    const drawn: Beat = { is: 'mirrored', who: 'c', faces: [14], sides: 20, least: 8, isImage: true };
    const hit: Beat = { is: 'mirrored', who: 'c', faces: [2, 1], sides: 6, least: 3, isImage: false };
    expect([...told(drawn), ...told(hit), ...told({ is: 'imageLost', who: 'c', left: 1 })]).toEqual([
      '神官の分身が身代わりになった（1d20：14、8以上で身代わり）',
      '神官の分身は身代わりにならなかった（2d6：2・1、3以上で身代わり）',
      '神官の分身が1体消えた（残り1体）',
    ]);
  });

  it('tells how large somebody has become: by the cells it takes up, or by its size where those are as many', () => {
    const grown = { is: 'grow', who: 'c' } as const;
    expect([...told({ ...grown, span: 2 }), ...told({ ...grown, span: 1, size: 'small' })]).toEqual([
      '神官は2マス四方の大きさになった',
      '神官のサイズが小型になった',
    ]);
  });

  it('tells whom a made hand goes between, and calls the hand by whose it is', () => {
    const guards = { is: 'guards', who: 'c', spell: 'arcane-hand' } as const;
    expect([...told({ ...guards, whom: 'g' }), ...told(guards)]).toEqual([
      '神官の秘術の手がグールの行く手をさえぎった',
      '神官の秘術の手が行く手をさえぎった',
    ]);
  });

  it('tells what a spell let its caster know, and leaves to the game master what the rules cannot answer', () => {
    const learns = (name: string, learnt: Extract<Beat, { is: 'learns' }>['learnt']): Beat => ({
      is: 'learns',
      who: 'c',
      name,
      learnt,
    });
    expect([
      ...told(learns('commune', { is: 'whether', of: 'foes', any: true })),
      ...told(learns('commune', { is: 'asked', words: '王は生きているか' })),
      ...told(learns('contact-other-plane', { is: 'asked', words: '王は生きているか', astray: true })),
      ...told(learns('identify', { is: 'spells', on: 'g', spells: ['bless'] })),
      ...told(learns('commune', { is: 'nothing', why: 'silence' })),
    ]).toEqual([
      '神官の神託。「この階に敵は残っているか」の答えは「はい」',
      '神官が神託で尋ねた：「王は生きているか」。GMが答えます',
      '神官が異界との接触で尋ねた：「王は生きているか」。今回はでたらめな答えになる。GMが答えます',
      '神官は鑑定で、グールにかかっている呪文を見分けた（祝福）',
      '神官の神託に答えは返ってこなかった',
    ]);
  });

  it('tells what became of a door, or of those a spell took along, and who rested by a spell', () => {
    const works = (name: string, wrought: Extract<Beat, { is: 'works' }>['wrought']): Beat => ({
      is: 'works',
      who: 'c',
      name,
      wrought,
    });
    expect([
      ...told(works('knock', { is: 'unlocked', at: 3 })),
      ...told(works('knock', { is: 'unlidded', at: 3 })),
      ...told(works('arcane-lock', { is: 'lidHeld', at: 3 })),
      ...told(works('teleport', { is: 'teleported', how: 'off', face: 80, miles: 6 })),
      ...told(works('plane-shift', { is: 'left', many: 3 })),
      ...told({ is: 'rests', who: 'f', name: 'prayer-of-healing' }),
      ...told(works('contingency', { is: 'keeps', spell: 'stoneskin', when: 'bloodied' })),
      ...told(works('contingency', { is: 'comesOff', spell: 'stoneskin' })),
    ]).toEqual([
      '神官の開錠が大きな音をたて、扉が開くようになった',
      '神官の開錠が大きな音をたて、落とし穴の蓋が開いた',
      '神官の秘術の錠で、落とし穴の蓋が閉じたまま動かなくなった',
      '神官の瞬間移動：d100で80。6マイル離れた場所に出て、2時間かけて歩いて戻る',
      '神官は次元移動で、別の次元へ移った（一緒に3人）',
      '戦士は短い休憩の効果を受けた',
      '神官は「不測の備え」に「石の肌」を込めた（HPが半分以下に減ったとき）',
      '神官の「不測の備え」が働き、込めた「石の肌」が効いた',
    ]);
  });

  it('tells where a soul out of its body goes, and what is struck of it by whose it is', () => {
    type Does = Extract<Beat, { is: 'soul' }>['does'];
    const soul = (does: Does, body?: string): Beat => ({ is: 'soul', who: 'c', does, ...(body ? { body } : {}) });
    const cast: Beat = { is: 'use', who: 'c', name: 'Magic Jar', as: 'action', targets: [], spell: 'magic-jar' };
    const [leaving] = told(cast, soul('leaves', 'f'));
    expect(leaving).toContain('神官の魂の器');
    expect(leaving).toContain('神官の魂が体を離れ、容器に宿った');
    expect([
      ...told(soul('takes', 'g')),
      ...told(soul('returns', 'g')),
      ...told(soul('returns')),
      ...told(soul('home', 'f')),
      ...told(soul('breaks')),
      ...told(soul('doffs', 'g')),
    ]).toEqual([
      '神官の魂がグールの体に入り、グールの魂は容器に閉じ込められた',
      '神官の魂が容器に戻り、グールの魂は自分の体に戻った',
      '神官の魂が容器に戻った',
      '神官の魂が自分の体に戻った',
      '神官の魂を留めていた呪文が終わり、容器が壊れた',
      '神官はグールの体が着ていた鎧を脱いだ',
    ]);
    const doffing = { is: 'soul', who: 'c', does: 'doffs', body: 'g' } as const;
    expect([
      ...told({ ...doffing, off: ['armour'] }),
      ...told({ ...doffing, off: ['shield'] }),
      ...told({ ...doffing, off: ['armour', 'shield'] }),
    ]).toEqual([
      '神官はグールの体が着ていた鎧を脱いだ',
      '神官はグールの体が構えていた盾を外した',
      '神官はグールの体が着ていた鎧を脱ぎ、盾を外した',
    ]);
    expect(told(struck({ target: jarIdOf('c') }))[0]).toContain('神官の魂の容器');
  });

  it('tells whose space a spell was cast from, where that was not of whoever cast it', () => {
    const cast: Beat = {
      is: 'use',
      who: 'c',
      name: 'Sacred Flame',
      as: 'action',
      targets: ['g'],
      spell: 'sacred-flame',
    };
    expect(told(cast)).toEqual(['神官の聖なる炎 → グール']);
    expect(told({ ...cast, through: 'f' })).toEqual(['神官の聖なる炎（戦士の位置から） → グール']);
  });

  it('names the double of somebody and the prison of one shut away by whose they are', () => {
    expect(told(struck({ who: 'g', target: doubleIdOf('c'), hit: false }))[0]).toContain('神官の幻');
    const prison = decodeI18nMessage(
      thingName(prisonIdOf('c'), {
        words: names.words,
        nameOf: (id) => NAMES[id],
        say: (key, params) => createSyncTranslate('ja')(`${THING_WORDS}.${key}`, params),
      })!,
      createSyncTranslate('ja')
    );
    expect(prison).toBe('神官を閉じ込めている牢');
  });

  it('tells what one in the power of another is told to do, in words as well', () => {
    const by = { who: 'c', to: 'g', name: 'dominate-monster' };
    expect([
      ...told({ is: 'order', ...by, does: 'strike', at: 's' }),
      ...told({ is: 'order', ...by, does: 'go' }),
      ...told({ is: 'order', ...by, does: 'guard' }),
      ...told({ is: 'order', ...by, does: 'control' }),
      ...told({ is: 'said', ...by, name: 'suggestion', words: '門を守れ' }),
      ...told({ is: 'said', ...by, name: 'imprisonment', words: '月が落ちる', ends: true }),
    ]).toEqual([
      '神官はグールに、スケルトンを攻撃するよう命じた',
      '神官はグールに、移動を命じた',
      '神官はグールに、身を守るよう命じた',
      '神官はグールを完全に支配した',
      '神官はグールに告げた：「門を守れ」',
      expect.stringMatching(/^神官はグールの.+が終わる条件を決めた：「月が落ちる」$/),
    ]);
  });

  it('tells of somebody going through a gate, and of limbs that are lost and grow again', () => {
    expect([
      ...told({ is: 'beyond', who: 'g', spell: 'gate' }),
      ...told({ is: 'limbLost', who: 'g', count: 1 }),
      ...told({ is: 'limbsGrown', who: 'g', count: 1 }),
    ]).toEqual([
      expect.stringMatching(/^グールは.+をくぐり、別の次元へ移った$/),
      'グールの手足が1本切り落とされた',
      'グールの失った手足が生えた',
    ]);
  });

  it('tells how far a spell is heard, what it shoves, and what somebody does with a thing it lights', () => {
    const chest = { id: 'a', kind: 'treasureChest', from: 0, to: 1 } as const;
    expect([
      ...told({ is: 'booms', who: 'c', name: 'thunderwave', at: 0, feet: 300 }),
      ...told({
        is: 'shoves',
        who: 'c',
        name: 'thunderwave',
        things: [chest, { ...chest, id: 'b' }, { arm: 'Longsword', from: 0, to: 1 }],
      }),
      ...told({ is: 'litThing', who: 'g', spell: 'light', does: 'covers' }),
      ...told({ is: 'litThing', who: 'g', spell: 'light', does: 'puts' }),
    ]).toEqual([
      expect.stringMatching(/^.+の大きな音が響いた（300フィート先まで聞こえる）$/),
      expect.stringMatching(/^.+で[^、]+、長剣が押し動かされた$/),
      expect.stringMatching(/^グールは.+のかかった物を覆った$/),
      expect.stringMatching(/^グールは.+のかかった物を置いた$/),
    ]);
  });

  it('tells of a curse taken off, of a plant that withers, and of one frozen into a statue that thaws', () => {
    expect([
      ...told({ is: 'uncursed', who: 'f', name: 'Longsword' }),
      ...told({ is: 'works', who: 'c', name: 'blight', wrought: { is: 'withered', at: 4 } }),
      ...told({ is: 'freezes', who: 'g' }),
      ...told({ is: 'thaws', who: 'g' }),
    ]).toEqual([
      '戦士は長剣の呪いから解かれ、同調が切れた',
      expect.stringMatching(/^神官の.+で、草木が枯れ果てた$/),
      'グールは氷の像になった',
      '氷の像になっていたグールが溶けた',
    ]);
  });
});

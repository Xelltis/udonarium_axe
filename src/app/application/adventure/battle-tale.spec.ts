import { type TaleNames, taleOf } from '@axe/application/adventure/battle-tale';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { SUPPORTED_LANGS } from '@axe/application/i18n/transloco.config';
import { scenesOf } from '@axe/domain/adventure/beat-look';
import type { Beat } from '@axe/domain/rules5e/battle';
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
    expect(told({ is: 'deathSave', who: 'f', face: 12, saved: 1, failed: 0 })).toEqual([
      '戦士の死亡セーヴ 12（成功1・失敗0）',
    ]);
    expect(told({ is: 'deathSave', who: 'f', face: 0, saved: 1, failed: 2 })).toEqual([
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
    expect(told({ is: 'deathSave', who: 'f', face: 12, saved: 1, failed: 0, again })).toEqual([
      '戦士の死亡セーヴ 12（成功1・失敗0）、英雄的ひらめきで出目3を振り直し',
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
      { is: 'save', who: 'g', name: '', ability: 'con', dc: 10, roll: roll(3), made: true, chosen: true },
      { is: 'condition', who: 'f', name: '', condition: 'prone', on: true },
      { is: 'condition', who: 'f', name: '', condition: 'prone', on: false },
      ...(['down', 'dead', 'up', 'steady', 'gone', 'back'] as const).map((is): Beat => ({ is, who: 'f' })),
      { is: 'dead', who: 'g' },
      { is: 'deathSave', who: 'f', face: 12, saved: 1, failed: 0 },
      { is: 'deathSave', who: 'f', face: 0, saved: 1, failed: 2 },
      { is: 'recharge', who: 'g', name: 'Bite', face: 6, ready: true },
      { is: 'hide', who: 'g', total: 15 },
      { is: 'lose', who: 'c', spell: 'bless' },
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
    expect(
      told({ is: 'shape', who: 'f', name: 'polymorph', into: 'brown-bear', called: 'Brown Bear', by: 'c' })
    ).toEqual([`戦士は${bear}に姿を変えた`]);
    expect(told({ is: 'shape', who: 'f', name: 'polymorph', into: null })).toEqual(['戦士は元の姿に戻った']);
  });

  it('tells how far a cloud a spell left drifts', () => {
    const cloud = decodeI18nMessage(names.words.doing('cloudkill'), createSyncTranslate('ja'));
    expect(told({ is: 'drift', who: 'c', spell: 'cloudkill', feet: 10 })).toEqual([`神官の${cloud}が10フィート流れた`]);
  });

  it('tells of what a spell left going once it has done all it may', () => {
    const guardian = decodeI18nMessage(names.words.doing('guardian-of-faith'), createSyncTranslate('ja'));
    expect(told({ is: 'fade', who: 'c', spell: 'guardian-of-faith' })).toEqual([`神官の${guardian}が消え去った`]);
  });

  it('tells how far a caster moves what its spell left', () => {
    const beam = decodeI18nMessage(names.words.doing('moonbeam'), createSyncTranslate('ja'));
    expect(told({ is: 'shift', who: 'c', spell: 'moonbeam', feet: 30 })).toEqual([`神官が${beam}を30フィート動かした`]);
  });
});

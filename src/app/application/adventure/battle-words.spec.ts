import { wordOver } from '@axe/application/adventure/battle-words';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import type { Beat } from '@axe/domain/rules5e/battle';
import { rulesNames } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

describe('wordOver', () => {
  const t = createSyncTranslate('ja');
  const words = new RulesWords(t, rulesNames(), () => undefined).said();
  const over = (beat: Beat) => {
    const one = wordOver(beat, words);
    return one && [one.who, decodeI18nMessage(one.word, t), one.tone];
  };
  const roll = { faces: [15], mode: 'plain' as const, bonus: 5, total: 20 };

  it('tells over the one struck at that a blow missed or struck hard, and nothing of a plain hit', () => {
    const blow = (hit: boolean, crit = false): Beat => ({
      is: 'attack',
      who: 'a',
      target: 'b',
      name: 'Longsword',
      roll,
      ac: 15,
      hit,
      crit,
      far: false,
      types: [],
    });
    expect([over(blow(false)), over(blow(true, true)), over(blow(true))]).toEqual([
      ['b', '外れ', 'plain'],
      ['b', 'クリティカル！', 'strong'],
      null,
    ]);
  });

  it('tells of a save made and not of one failed, which what follows shows', () => {
    const save = (made: boolean): Beat => ({ is: 'save', who: 'a', name: 'Web', ability: 'dex', dc: 12, roll, made });
    expect([over(save(true)), over(save(false))]).toEqual([['a', 'セーヴ成功', 'good'], null]);
  });

  it('tells of harm that does nothing, and leaves any other to its number', () => {
    const hurt = (amount: number): Beat => ({ is: 'hurt', who: 'a', name: '', amount, parts: [], hp: 9, tempHp: 0 });
    expect([over(hurt(0)), over(hurt(3))]).toEqual([['a', '効かない', 'plain'], null]);
  });

  it('names a state as it comes on, and not as it goes', () => {
    const state = (on: boolean): Beat => ({ is: 'condition', who: 'a', name: 'Web', condition: 'restrained', on });
    expect([over(state(true)), over(state(false))]).toEqual([['a', '拘束', 'bad'], null]);
  });

  it('names the omen a shrine answers with over whoever prayed, and no other boon', () => {
    const under = (name: string, on = true): Beat => ({ is: 'boon', who: 'a', name, on });
    expect([under('omen-ward'), under('omen-doubt')].map(over)).toEqual([
      ['a', '守りの加護', 'good'],
      ['a', '迷いの呪い', 'bad'],
    ]);
    expect([under('omen-ward', false), under('bless')].map(over)).toEqual([null, null]);
    const healed = (name: string): Beat => ({ is: 'heal', who: 'a', name, amount: 5, hp: 9 });
    const struck = (name: string): Beat => ({ is: 'hurt', who: 'a', name, amount: 5, parts: [], hp: 3, tempHp: 0 });
    expect([healed('omen-mend'), struck('omen-toll')].map(over)).toEqual([
      ['a', '癒しの加護', 'good'],
      ['a', '命を削る呪い', 'bad'],
    ]);
    expect([healed('holy-spring'), struck('Claw')].map(over)).toEqual([null, null]);
  });

  it('counts the death saves until they come to an end', () => {
    const save = (saved: number, failed: number): Beat => ({ is: 'deathSave', who: 'a', saved, failed, made: true });
    expect(over(save(1, 2))).toEqual(['a', '死亡セーヴ 成功1・失敗2', 'plain']);
    expect(over(save(0, 0))).toBeNull();
  });

  it('tells of a trap or a lock over the one who noticed it, put a hand to it or set it off', () => {
    const who = 'f';
    expect(
      [
        { is: 'spotted' as const, who, name: 'snare-pit', cells: [] },
        { is: 'disarm' as const, who, name: 'snare-pit', made: true },
        { is: 'disarm' as const, who, name: 'snare-net', made: false },
        { is: 'unlock' as const, who, dc: 15, roll, made: true, cells: [] },
        { is: 'unlock' as const, who, dc: 15, roll, made: false, cells: [] },
        { is: 'sprung' as const, who, name: 'snare-net', at: 0, cells: [] },
        { is: 'sprung' as const, who, name: 'snare-keg', at: 0, cells: [] },
      ].map(over)
    ).toEqual([
      [who, '罠だ！', 'good'],
      [who, '罠を外した', 'good'],
      [who, '外しそこねた', 'bad'],
      [who, '錠を開けた', 'good'],
      [who, '錠が開かない', 'bad'],
      [who, '落ちてくる網！', 'bad'],
      null,
    ]);
  });

  it('tells of one who makes out an illusion', () => {
    expect(over({ is: 'madeOut', who: 'a', spell: 'silent-image' })).toEqual(['a', '幻だ！', 'good']);
  });

  it('tells of one who hides, and of nothing done by those who only walk', () => {
    expect(over({ is: 'hide', who: 'a', total: 14 })).toEqual(['a', '隠れた', 'plain']);
    expect(over({ is: 'walk', who: 'a', way: [0, 1], feet: 5, how: 'walk' })).toBeNull();
  });
});

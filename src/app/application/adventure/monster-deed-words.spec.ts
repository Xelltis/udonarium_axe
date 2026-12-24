import { type TaleNames, taleOf } from '@axe/application/adventure/battle-tale';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { SUPPORTED_LANGS } from '@axe/application/i18n/transloco.config';
import { scenesOf } from '@axe/domain/adventure/beat-look';
import type { Beat } from '@axe/domain/rules5e/battle';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

type Lang = (typeof SUPPORTED_LANGS)[number];

/** What a creature of a book does by a name, in the words of a language. */
function lineOf(lang: Lang, edition: RulesEdition, id: string, name: string): string {
  const { monster, spellOf } = rulesShelf(edition);
  const { actions = [], bonus = [], reactions = [], legendary = [] } = monster(id);
  const deed = [...actions, ...bonus, ...reactions, ...legendary].find((one) => one.name === name);
  return new RulesWords(createSyncTranslate(lang), rulesNames(), spellOf).line(deed ?? expect.fail(`no ${name}`));
}

/** What single monsters do, by the book and the creature, and what the line of it is to tell in Japanese. */
const DEEDS = [
  ['5.2.1', 'kraken', 'Fling', 'つかんでいる相手を60フィート以内の見える場所へ投げる（そこにいる者もセーヴ）'],
  ['5.2.1', 'kraken', 'Toxic Ink', 'そのあと、移動速度まで動く'],
  ['5.2.1', 'stone-giant', 'Deflect Missile', '遠隔攻撃の打撃・刺突・斬撃が当たったとき、ダメージを1d10+6減らす'],
  ['5.2.1', 'shambling-mound', 'Charged Tendril', '5フィート引き寄せる'],
  ['5.2.1', 'shambling-mound', 'Engulf', '使い手のいるマスへ引き込む'],
  ['5.2.1', 'tarrasque', 'Thunderous Bellow', '誰も身に着けていない物も'],
  ['5.2.1', 'black-pudding', 'Eat Through', 'そばにある扉や格子を、1ラウンドかけて食い破る'],
  ['5.1', 'dryad', 'End Fey Charm', '選んだ1体に掛けた妖精の魅了を終える'],
  ['5.1', 'octopus', 'Ink Cloud', '水の流れに散る'],
  ['5.1', 'mimic', 'Pseudopod', '使い手が中型の物の姿なら、脱出の難易度13、脱出の判定は不利'],
  ['5.1', 'azer', 'Warhammer', '両手で使うと代わりに1d10+3打撃'],
] as const satisfies readonly (readonly [RulesEdition, string, string, string])[];

describe('the words of what a monster does to those it has hold of, or that touch it', () => {
  it.each(DEEDS)('tell what it does (%s %s: %s)', (edition, id, name, told) => {
    expect(lineOf('ja', edition, id, name)).toContain(told);
  });

  it.each(SUPPORTED_LANGS)('are there for each of them (%s)', (lang) => {
    const lines = DEEDS.map(([edition, id, name]) => lineOf(lang, edition, id, name));
    expect(lines.filter((line) => line === '' || line.includes('{{') || line.includes('feature.'))).toEqual([]);
  });
});

describe('the tale of what a monster does on the way of it', () => {
  const NAMES: Record<string, string> = { b: 'カエル', k: 'クラーケン' };
  const names: TaleNames = {
    nameOf: (id) => NAMES[id],
    isHero: () => false,
    words: new RulesWords(() => '', rulesNames(), rulesShelf('5.1').spellOf).said(),
  };
  const told = (beat: Beat): string =>
    scenesOf([beat])
      .map((scene) => decodeI18nMessage(taleOf(scene, names), createSyncTranslate('ja')))
      .join();

  it('says how high it leaps to strike, that it leaps out of a pit, and that its ink is gone', () => {
    expect(told({ is: 'leapsUp', who: 'b', feet: 10 })).toBe('カエルは10フィート跳び上がって攻撃した');
    expect(told({ is: 'climb', who: 'b', feet: 10, left: 0, leaps: true })).toBe('カエルは穴から跳び出した');
    expect(told({ is: 'climb', who: 'b', feet: 10, left: 5 })).toBe('カエルは穴を10フィート登った（残り5フィート）');
    expect(told({ is: 'washed', who: 'k', spell: 'ink-cloud-kraken' })).toBe(
      'クラーケンの墨の雲が水の流れに散らされた'
    );
  });
});

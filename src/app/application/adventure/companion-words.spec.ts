import { type TaleNames, taleOf } from '@axe/application/adventure/battle-tale';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import type { SupportedLang } from '@axe/application/i18n/transloco.config';
import { SUPPORTED_LANGS } from '@axe/application/i18n/transloco.config';
import { scenesOf } from '@axe/domain/adventure/beat-look';
import type { Beat } from '@axe/domain/rules5e/battle';
import { attackOfSpell, scaled } from '@axe/domain/rules5e/blows';
import { battleOf, casterOf, fighterIn, rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

type Lang = SupportedLang;

/** What the tile of a spell says it does, in one language. */
function toldOf(id: string, lang: Lang = 'ja'): string {
  const { spellOf } = rulesShelf('5.2.1');
  const spell = spellOf(id)!;
  const caster = fighterIn(battleOf([['me', casterOf({ [id]: spell.level }), 5, 5]]), 'me');
  const cast = { spell, known: { spell: id }, level: spell.level, dc: 13, bonus: 5, plus: 3 };
  const words = new RulesWords(createSyncTranslate(lang), rulesNames(), spellOf);
  return words.casting(cast, scaled(caster, cast), attackOfSpell(caster, cast));
}

function told(lang: Lang, beat: Beat): string {
  const names: TaleNames = {
    nameOf: (id) => id,
    isHero: () => true,
    words: new RulesWords(() => '', rulesNames(), rulesShelf('5.2.1').spellOf).said(),
  };
  const [scene] = scenesOf([beat]);
  return decodeI18nMessage(taleOf(scene, names), createSyncTranslate(lang));
}

describe('the words of those a spell has come along', () => {
  it('tell a familiar, a copy and one that only serves from one that fights', () => {
    expect(toldOf('find-familiar')).toContain('使い魔を呼ぶ');
    expect(toldOf('simulacrum')).toContain('写し身を作る');
    expect(toldOf('unseen-servant')).toContain('戦わずに仕える者を呼び出す');
    expect(toldOf('unseen-servant')).toContain('60フィートより離れると終わる');
    expect(toldOf('phantom-steed')).toContain('呼び出された者がダメージを受けると終わる');
    expect(toldOf('phantom-steed')).toContain('呼び出された者は10ラウンドかけて薄れて消える');
    expect(toldOf('unseen-servant')).not.toContain('薄れて');
    expect(toldOf('summon-dragon')).toContain('共に戦わせる');
  });

  it('tell of one sent off otherwise than of one that is gone', () => {
    const [off, gone] = [told('ja', { is: 'vanish', who: 'f', off: true }), told('ja', { is: 'vanish', who: 'f' })];
    expect(off).not.toBe(gone);
    expect(off).toContain('f');
  });

  it('tell how somebody got on and off, who holds the reins, and that what called it is over', () => {
    const [on, led] = [
      told('ja', { is: 'mounts', who: 'r', on: 'm', way: [] }),
      told('ja', { is: 'mounts', who: 'r', on: 'm', way: [], leads: true }),
    ];
    expect(on).toContain('r');
    expect(on).toContain('m');
    const off = (['down', 'thrown', 'feet', 'parted'] as const).map((how) =>
      told('ja', { is: 'dismounts', who: 'r', from: 'm', way: [], how })
    );
    const reins = [true, false].map((leads) => told('ja', { is: 'reins', who: 'r', on: 'm', leads }));
    const all = [on, led, ...off, ...reins, told('ja', { is: 'fades', who: 'm', name: 'phantom-steed', turns: 10 })];
    expect(all.every((line) => line !== '')).toBe(true);
    expect(new Set([on, ...off, ...reins]).size).toBe(7);
  });

  it.each(SUPPORTED_LANGS)('are there in every language (%s)', (lang) => {
    const lines = [
      ...['find-familiar', 'simulacrum', 'floating-disk', 'phantom-steed'].map((id) => toldOf(id, lang)),
      told(lang, { is: 'vanish', who: 'f', off: true }),
      told(lang, { is: 'mounts', who: 'r', on: 'm', way: [], leads: true }),
      told(lang, { is: 'reins', who: 'r', on: 'm', leads: false }),
      told(lang, { is: 'dismounts', who: 'r', from: 'm', way: [], how: 'thrown' }),
      told(lang, { is: 'fades', who: 'm', name: 'phantom-steed', turns: 10 }),
    ];
    for (const line of lines) expect(line).toMatch(/^(?!.*(feature\.|\{\{)).+/);
  });
});

import { type TaleNames, taleOf } from '@axe/application/adventure/battle-tale';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { scenesOf } from '@axe/domain/adventure/beat-look';
import { type Beat, fighterFrom } from '@axe/domain/rules5e/battle';
import { attackOfSpell, scaled, type SpellCast } from '@axe/domain/rules5e/blows';
import { type RulesEdition, spellInWay } from '@axe/domain/rules5e/rules-data';
import { APP_LANGUAGES } from '@axe/testing/app-words';
import { dummy, rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

describe('the words of the spells of the lowest levels', () => {
  const ja = createSyncTranslate('ja');
  const caster = fighterFrom('me', 'party', dummy({ cr: 1 }), 0, 1);

  /** What a spell is said to do as it is cast, out of a slot of a level where one is told. */
  function said(edition: RulesEdition, id: string, level?: number, way?: string): string {
    const { spellOf } = rulesShelf(edition);
    const spell = spellInWay(spellOf(id)!, way);
    const cast: SpellCast = { spell, known: { spell: id }, level: level ?? spell.level, dc: 13, bonus: 5, plus: 3 };
    return new RulesWords(ja, rulesNames(), spellOf).casting(cast, scaled(caster, cast), attackOfSpell(caster, cast));
  }

  it('tell of a mark that goes on to another, and when', () => {
    const later = '印を付けた相手のHPが0になったら、以後の手番のボーナスアクションで別の相手に付け直せる';
    const now = '印を付けた相手のHPが0になったら、ボーナスアクションで別の相手に付け直せる';
    expect(said('5.1', 'hunters-mark')).toContain(later);
    expect(said('5.2.1', 'hex')).toContain(later);
    expect(said('5.2.1', 'hunters-mark')).toContain(now);
    expect(said('5.1', 'hunters-mark')).toContain('かけた者の武器攻撃が当たると+1d6');
    expect(said('5.2.1', 'hunters-mark')).not.toContain('武器攻撃');
    for (const edition of ['5.1', '5.2.1'] as const) {
      expect(said(edition, 'hunters-mark')).toContain('かけた者は、この相手を見つける判定が有利');
    }
  });

  it('tell of the one weapon a spell makes magic, and how much the sharper out of a slot', () => {
    for (const edition of ['5.1', '5.2.1'] as const) {
      expect(said(edition, 'magic-weapon')).toContain('触れた者が持つ、魔法のかかっていない武器1つの命中とダメージ+1');
      expect(said(edition, 'magic-weapon', 6)).toContain('命中とダメージ+3');
    }
    expect(
      [said('5.1', 'magic-weapon', 3), said('5.2.1', 'magic-weapon', 3)].map((one) => /ダメージ\+\d/.exec(one)?.[0])
    ).toEqual(['ダメージ+1', 'ダメージ+2']);
  });

  it('tell of one driven off, of the dash at once and of what is lent', () => {
    expect(said('5.2.1', 'dissonant-whispers')).toContain(
      'リアクションが残っていれば、直ちにそれを使い、最も安全な道で使い手からできるだけ遠くへ逃げる'
    );
    expect(said('5.1', 'expeditious-retreat')).toContain('唱えてすぐに走る');
    const lent = 'その一時HPは、効果が終わると残りも消える';
    expect(['heroism', 'false-life'].map((id) => said('5.1', id).includes(lent))).toEqual([true, true]);
    expect(['heroism', 'false-life'].map((id) => said('5.2.1', id).includes(lent))).toEqual([false, false]);
  });

  it('tell of whom a blur does nothing against, and of the blows a favor is on', () => {
    const seen = '目に頼る相手から攻撃されると不利';
    expect(said('5.2.1', 'blur')).toContain(seen);
    expect(said('5.2.1', 'foresight')).not.toContain(seen);
    expect(said('5.2.1', 'divine-favor')).toContain('手に持つ武器の一撃に+1d4');
    expect(said('5.1', 'divine-favor')).not.toContain('素手は除く');
  });

  it('tell of the cold of a knife of ice by the slot, and of its point as it is', () => {
    expect(said('5.2.1', 'ice-knife')).toMatch(/1d10刺突.*2d6冷気/);
    expect(said('5.2.1', 'ice-knife', 3)).toMatch(/1d10刺突.*4d6冷気/);
  });

  it('tell of one that runs off with its reaction, in every language', () => {
    const names: TaleNames = {
      nameOf: (id) => id.toUpperCase(),
      isHero: (id) => id === 'f',
      words: new RulesWords(() => '', rulesNames(), rulesShelf('5.2.1').spellOf).said(),
    };
    const beats: Beat[] = [{ is: 'driven', who: 'g', from: 'f', name: 'dissonant-whispers' }];
    const told = APP_LANGUAGES.map((language) =>
      scenesOf(beats).map((scene) => decodeI18nMessage(taleOf(scene, names), createSyncTranslate(language)))
    );
    expect(told[0]).toEqual(['Gは「不協和のささやき」に追い立てられ、リアクションでFから逃げる']);
    for (const [line] of told) expect(line).not.toMatch(/feature\.|\{\{|undefined/);
  });
});

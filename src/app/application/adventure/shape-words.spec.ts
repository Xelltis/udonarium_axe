import { dressFighter } from '@axe/application/adventure/battle-dress';
import { type TaleNames, taleOf } from '@axe/application/adventure/battle-tale';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { SUPPORTED_LANGS } from '@axe/application/i18n/transloco.config';
import { ObjectStore } from '@axe/core/sync/object-store';
import { scenesOf } from '@axe/domain/adventure/beat-look';
import { GameCharacter } from '@axe/domain/character/game-character';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import type { Beat, Fighter } from '@axe/domain/rules5e/battle';
import { attackOfSpell, scaled } from '@axe/domain/rules5e/blows';
import { STORING } from '@axe/domain/rules5e/guardian-bond';
import { type RulesEdition, spellInWay } from '@axe/domain/rules5e/rules-data';
import { stakesOf } from '@axe/domain/rules5e/staking';
import { wildShapeOf } from '@axe/domain/rules5e/wild-shapes';
import { battleOf, dummy, fighterIn, rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const NAMES: Record<string, string> = { f: '戦士', c: '神官', g: 'グール' };
const wordsIn = (lang: 'ja' | 'en' | 'ko', edition: RulesEdition = '5.2.1'): RulesWords =>
  new RulesWords(createSyncTranslate(lang), rulesNames(), rulesShelf(edition).spellOf);

/** What is told of something in one language. */
function told(lang: 'ja' | 'en' | 'ko', ...beats: Beat[]): string[] {
  const names: TaleNames = {
    nameOf: (id) => NAMES[id],
    isHero: (id) => id !== 'g',
    words: new RulesWords(() => '', rulesNames(), rulesShelf('5.2.1').spellOf).said(),
  };
  return scenesOf(beats).map((scene) => decodeI18nMessage(taleOf(scene, names), createSyncTranslate(lang)));
}

describe('the words of what monsters become', () => {
  const beats: Beat[] = [
    { is: 'changes', who: 'g', into: 'bat', span: 1 },
    { is: 'changes', who: 'g', into: 'true', span: 1 },
    { is: 'splits', who: 'g', as: 'h', name: 'Split', size: 'medium', hp: 20 },
    { is: 'possess', who: 'f', by: 'g', name: 'Possession', on: true },
    { is: 'possess', who: 'f', by: 'g', name: 'Possession', on: false },
    { is: 'escapes', who: 'g', name: 'Misty Escape', as: 'away' },
    { is: 'escapes', who: 'g', name: 'Misty Escape', as: 'home' },
    { is: 'escapes', who: 'g', name: 'Misty Escape', as: 'late' },
    { is: 'stores', who: 'c', at: 'g', spell: 'fireball', level: 3, as: 'kept' },
    { is: 'stores', who: 'c', at: 'g', spell: 'fireball', level: 3, as: 'ordered' },
    { is: 'stores', who: 'c', at: 'g', spell: 'fireball', level: 3, as: 'due' },
  ];

  it('tell of each of it by who does it, to whom, and what with', () => {
    expect(beats.flatMap((beat) => told('ja', beat))).toEqual([
      'グールはコウモリに変わった',
      'グールは本来の姿に戻った',
      'グールは2体に分かれた（HPは20ずつ）',
      'グールが戦士に取り憑き、その体を操りはじめた',
      'グールが戦士の体から出た',
      'グールは「霧の脱出」で滅びを免れ、休む場所へ逃げはじめた',
      'グールは休む場所に戻り、身を横たえた',
      'グールは休む場所に戻れないまま、時間が尽きた',
      '神官は3レベルの「火球」をグールの中に蓄えた',
      '神官はグールに、蓄えた「火球」を唱えるよう命じた',
      '神官の決めておいた時が来て、グールが蓄えた「火球」を唱える',
    ]);
  });

  it('are there in every language', () => {
    for (const lang of SUPPORTED_LANGS) {
      const lines = beats.flatMap((beat) => told(lang as 'ja', beat));
      expect(lines, lang).toHaveLength(beats.length);
      expect(
        lines.filter((line) => /feature\.|\{\{/.test(line)),
        lang
      ).toEqual([]);
    }
  });
});

describe('the words of what they do', () => {
  const linesOf = (edition: RulesEdition, monster: string, name: string): string => {
    const { actions = [], bonus = [], reactions = [] } = rulesShelf(edition).monster(monster);
    return wordsIn('ja', edition).line([...actions, ...bonus, ...reactions].find((one) => one.name === name)!);
  };

  it('tell the shapes one may change into, and what splitting takes', () => {
    expect(linesOf('5.2.1', 'vampire', 'Shape-Shift')).toBe('ほかの姿に変わるか、本来の姿に戻る');
    expect(linesOf('5.2.1', 'black-pudding', 'Split')).toMatch(/斬撃.*電撃|電撃.*斬撃/);
    expect(linesOf('5.1', 'ghost', 'Possession')).toContain('取り憑いて、その体を操る');
  });

  it('tell whom a stake may be driven through, and what comes of it', () => {
    const battle = battleOf(
      [
        ['foe', rulesShelf('5.1').monster('vampire'), 5, 5],
        ['hero', dummy(), 6, 5],
      ],
      { edition: '5.1' }
    );
    const foe = fighterIn(battle, 'foe');
    foe.rests = foe.at;
    foe.effects.push({ name: 'x', from: 'hero', condition: 'paralyzed' });
    const [stake] = stakesOf(battle, fighterIn(battle, 'hero'));
    const said = wordsIn('ja', '5.1').line(stake);
    expect(said).toContain('心臓に杭を打てる「行動不能」の相手にだけ使える');
    expect(said).toContain('吸血鬼は杭が抜かれるまで「麻痺」');
  });
});

describe('the words of a spell that turns somebody into a shape', () => {
  const [caster] = battleOf([['me', dummy({ cr: 17 }), 0, 0]]).fighters;
  const said = (edition: RulesEdition, id: string, way?: string, lang: 'ja' | 'en' | 'ko' = 'ja'): string => {
    const found = rulesShelf(edition).spellOf(id)!;
    const spell = way === undefined ? found : spellInWay(found, way);
    const cast = { spell, known: { spell: id }, level: spell.level, dc: 17, bonus: 9, plus: 5 };
    return wordsIn(lang, edition).casting(cast, scaled(caster, cast), attackOfSpell(caster, cast));
  };

  it('tell whose the hit points are in it, and what ends it, by either edition', () => {
    const [older, newer] = (['5.1', '5.2.1'] as const).map((edition) => said(edition, 'polymorph'));
    expect(older).toContain('脅威度が対象の脅威度（なければレベル）以下');
    expect(older).toContain('姿のHPを別に持つ。それがなくなると元の姿に戻り、残りのダメージは自分のHPで受ける');
    expect(older).toContain('自分で姿を変えられる相手と、HPが0の相手には効かない');
    expect(newer).toContain('自分のHPは変わらず、一時HPがなくなると元の姿に戻る');
    expect(newer).not.toContain('効かない');
    for (const one of [older, newer]) expect(one).toContain('話すことも呪文を使うこともできない');
  });

  it('tell what else one may do in it, and that it may be another by and by', () => {
    const [older, newer] = (['5.1', '5.2.1'] as const).map((edition) => said(edition, 'animal-shapes'));
    for (const one of [older, newer]) {
      expect(one).toContain('脅威度4以下');
      expect(one).toContain('大型以下の姿だけ');
      expect(one).toContain('アクションで別の姿に変え直せる');
    }
    expect([older, newer].map((one) => one.includes('ボーナスアクションで元の姿に戻れる'))).toEqual([false, true]);
    const changes = (['5.1', '5.2.1'] as const).map((edition) => said(edition, 'shapechange'));
    expect(changes.map((one) => one.includes('伝説的アクションも使える'))).toEqual([false, true]);
    expect(changes[0]).toContain('クラスや種族の特徴を保つ');
    expect(changes[1]).toContain('習熟、呪文を保つ');
  });

  it('tell what becomes of what a druid has on, and that it has to have seen a beast by the older rules', () => {
    const shape = (edition: RulesEdition): string => {
      const level = 8;
      const druid = adventurerOf('druid', level, edition);
      const wild = [...(druid.actions ?? []), ...(druid.bonus ?? [])].flatMap((one) =>
        one.kind === 'spells' ? one.spells.filter(({ spell }) => spell === wildShapeOf(level)) : []
      );
      expect(wild.length).toBeGreaterThan(0);
      const spell = rulesShelf(edition).spellOf(wildShapeOf(level))!;
      const cast = { spell, known: { spell: spell.id }, level: 0, dc: 15, bonus: 7, plus: 4 };
      return wordsIn('ja', edition).casting(cast, scaled(caster, cast), attackOfSpell(caster, cast));
    };
    const [older, newer] = [shape('5.1'), shape('5.2.1')];
    const gear = '装備は、着られる姿なら着たまま働く。床に落とすことも、姿に溶け込ませることも選べる';
    expect([older.includes(gear), newer.includes(gear)]).toEqual([true, true]);
    expect([older, newer].map((one) => one.includes('見たことのあるものだけ'))).toEqual([true, false]);
  });

  it('tell each of the ways of true polymorph for itself', () => {
    expect(said('5.2.1', 'true-polymorph', 'into-thing')).toContain('対象より大きくない1つの物に変える');
    expect(said('5.2.1', 'true-polymorph', 'out-of-thing')).toContain(
      '大型以下の物を、脅威度9以下のクリーチャーに変える'
    );
    expect(said('5.2.1', 'true-polymorph', 'into-creature')).toContain('解呪されるまで続く');
  });

  it('are there in every language', () => {
    for (const lang of SUPPORTED_LANGS)
      for (const edition of ['5.1', '5.2.1'] as const) {
        const { spells } = rulesShelf(edition);
        const shaping = spells.filter(
          ({ kind, ways }) => kind === 'shape' || ways?.some((way) => way.kind === 'shape')
        );
        const told = shaping.flatMap(({ id, ways }) =>
          (ways?.map((way) => way.id) ?? [undefined]).map((way) => said(edition, id, way, lang as 'ja'))
        );
        expect(told.length, lang).toBeGreaterThan(4);
        expect(told.filter((line) => /feature\.|\{\{/.test(line) || line === '')).toEqual([]);
      }
  });
});

describe('the badges of what they become', () => {
  const store = ObjectStore.instance;

  afterEach(() => {
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  function badgesOf(side: Fighter['side'], over: Partial<Fighter>): string[] {
    const piece = GameCharacter.create('戦士', 1, '');
    const battle = battleOf([[side === 'party' ? 'hero' : 'foe', dummy(), 0, 0]]);
    const [fighter] = battle.fighters;
    dressFighter(piece, { ...fighter, ...over }, () => false, wordsIn('ja'));
    return piece.buffs.list().map(({ name }) => name);
  }

  it('tell of a body another has the use of, of one in a body, and of one that gets away as mist', () => {
    expect(badgesOf('party', { effects: [{ name: 'Possession', from: 'g', rides: true }] })).toEqual(['憑依']);
    expect(badgesOf('foes', { effects: [{ name: 'gone', from: 'g', riding: true }] })).toEqual(['ほかの体の中']);
    expect(badgesOf('foes', { hp: 0, escaped: { left: 9 } })).toEqual(['霧になって逃走中']);
    expect(badgesOf('foes', { hp: 0, escaped: { lain: 9 } })).toEqual([]);
  });

  it('tell what spell a guardian of the party holds, and of a foe’s nothing', () => {
    const stored = { known: { spell: 'fireball', level: 3 }, by: 'c', dc: 14, bonus: 6, plus: 3 };
    expect(badgesOf('party', { stored })).toEqual(['蓄えた呪文：火球（3レベル）']);
    expect(badgesOf('foes', { stored })).toEqual([]);
  });

  it('call what guardians do by names of their own', () => {
    const words = wordsIn('ja');
    expect(words.trait(STORING)).toBe('呪文の保存');
    expect(['Order the Guardian', 'Stake to the Heart', 'Leave the Body'].map((one) => words.action(one))).toEqual([
      '蓄えた呪文を唱えるよう命じる',
      '心臓に杭を打つ',
      '体から出る',
    ]);
  });
});

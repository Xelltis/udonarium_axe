import { pickLabelOf, pickNameOf, pickOptionsOf, shelvesOf } from '@axe/application/adventure/pick-names';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { ADVENTURER_ROLES } from '@axe/domain/rules5e/adventurers';
import type { ChoiceMade } from '@axe/domain/rules5e/class-choices';
import { choicesFor } from '@axe/testing/rules5e-adventurers';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

describe('the names of what an adventurer chooses', () => {
  const t = createSyncTranslate('ja');
  const words = new RulesWords(t, rulesNames(), rulesShelf('5.2.1').spellOf);

  it('are those of the rules for a weapon, a spell, a creature and a feat, and English till those are there', () => {
    expect([
      pickNameOf('greatsword', undefined, t, words),
      pickNameOf('fire-bolt', 'spells', t, words),
      pickNameOf('wolf', 'creatures', t, words),
      pickNameOf('skilled', 'feats', t, words),
    ]).toEqual(['大剣', '炎の矢', 'オオカミ', '多芸']);
    expect([pickNameOf('greatsword', undefined, t), pickNameOf('skilled', 'feats', t)]).toEqual([
      'Greatsword',
      'Skilled',
    ]);
    expect([pickNameOf('fire-bolt', 'spells', t), pickNameOf('wolf', 'creatures', t)]).toEqual(['fire-bolt', 'wolf']);
  });

  it('are those of the language for what else there is', () => {
    const named = (option: string, are?: ChoiceMade['are']) => pickNameOf(option, are, t, words);
    expect(named('two-handaxes')).toBe('手斧2本');
    expect(named('dragon')).toBe('竜');
    expect(named('fire')).toBe('火');
    expect(named('cleric', 'callings')).toBe('僧侶');
    expect([named('stealth', 'skills'), named('smiths-tools', 'skills')]).toEqual(['隠密', '鍛冶道具']);
    expect(named('cha', 'abilities')).toBe('魅力');
    expect([named('scores', 'feats'), named('archery', 'feats')]).toEqual(['能力値を上げる', '弓術']);
    expect([named('keep', 'spells'), named('keep')]).toEqual(['変えない', '変えない']);
  });

  it('tell a spell from what else goes by the same id', () => {
    const spell = vi.fn((id: string) => `<${id}>`);
    expect(['shield', 'light'].map((id) => pickNameOf(id, 'spells', t, { spell }))).toEqual(['<shield>', '<light>']);
    expect(pickNameOf('shield', undefined, t, { spell })).toBe('盾');
  });

  it('are those of what it is taught, with what that was taken for', () => {
    const named = (option: string) => pickNameOf(option, 'arts', t, words);
    expect(named('devils-sight')).toBe('悪魔の目');
    expect(named('agonizing-blast+eldritch-blast')).toBe('苦悶の光線（妖術の光線）');
    expect(named('lessons-of-the-first-ones+skilled')).toBe('始祖の教え（多芸）');
    expect(named('quickened-spell')).toBe(words.trait('Quickened Spell'));
    expect(named('keep')).toBe('変えない');
  });

  it('go with the level of a spell, those of a level laid out together after what is none', () => {
    const { spellOf } = rulesShelf('5.2.1');
    const options = pickOptionsOf(['keep', 'fireball', 'light', 'sleep'], 'spells', t, words, spellOf);
    expect(options.map(({ level }) => level)).toEqual([undefined, 3, 0, 1]);
    expect(shelvesOf(options, t).map(({ name, options: of }) => [name, of.map(({ id }) => id)])).toEqual([
      ['', ['keep']],
      ['初級', ['light']],
      ['1レベル', ['sleep']],
      ['3レベル', ['fireball']],
    ]);
    const plain = pickOptionsOf(['light', 'shield'], undefined, t, words, spellOf);
    expect(plain.some(({ level }) => level !== undefined)).toBe(false);
    expect(shelvesOf(plain, t)).toEqual([{ name: '', options: plain }]);
  });

  it('are those of both for two chosen as one', () => {
    expect(pickNameOf('longsword+dagger', undefined, t, words)).toBe('長剣と短剣');
  });

  it('tell each choice by its sort, whatever level it came at, and by which of several it is', () => {
    expect(pickLabelOf({ id: 'raises@4.2', nth: 2 }, t)).toBe('上げる能力値2');
    expect(pickLabelOf({ id: 'expertise@6.1', group: 'expertise@6', nth: 1 }, t)).toBe('専門家の腕で伸ばすもの1');
    expect(pickLabelOf({ id: 'known-form-3', group: 'known-form', nth: 3 }, t)).toBe('覚えている姿3');
    expect(pickLabelOf({ id: 'initiate-in@1~5', about: 'cleric' }, t)).toBe('魔法の手ほどき（僧侶）で入れる呪文');
  });

  it('are there in Japanese for all there is to choose, no two choices of a level called the same', () => {
    const feats = { 'grows@4': 'skilled', 'grows@8': 'magic-initiate', 'initiate-out@8~9': 'light' };
    const isJapanese = (name: string): boolean => /[ぁ-んァ-ヶ一-龠]/.test(name) && !name.includes('feature.');
    for (const edition of ['5.1', '5.2.1'] as const) {
      const told = new RulesWords(t, rulesNames(), rulesShelf(edition).spellOf, edition);
      for (const role of ADVENTURER_ROLES) {
        const choices = choicesFor(role, 20, edition, feats, 'k2x9').filter(({ isKept }) => !isKept);
        const labels = choices.map((one) => `${one.from} ${pickLabelOf(one, t)}`);
        expect(labels.filter((label) => !isJapanese(label))).toEqual([]);
        expect(labels.filter((label, at) => labels.indexOf(label) !== at)).toEqual([]);
        for (const { of, are } of choices) {
          const names = of.map((option) => pickNameOf(option, are, t, told));
          expect(names.filter((name) => !isJapanese(name))).toEqual([]);
          expect(names.filter((name, at) => names.indexOf(name) !== at)).toEqual([]);
        }
      }
    }
  });
});

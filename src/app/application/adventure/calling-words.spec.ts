import { ledWords, risingWords } from '@axe/application/adventure/calling-words';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { spellInWay } from '@axe/domain/rules5e/rules-data';
import { rulesShelf } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const t = createSyncTranslate('ja');
const spellOf = (edition: RulesEdition, id: string, way?: string) => {
  const spell = rulesShelf(edition).spellOf(id)!;
  return way === undefined ? spell : spellInWay(spell, way);
};

describe('what is told of those a spell calls up', () => {
  it('says what the dead rise out of and how many, and of whom hold is taken again', () => {
    expect(risingWords(t, spellOf('5.1', 'animate-dead', 'raise'))).toContain('10フィート');
    expect(risingWords(t, spellOf('5.1', 'animate-dead', 'renew'))).toContain('24時間');
    expect(risingWords(t, spellOf('5.1', 'animate-dead', 'renew'))).toContain('4');
    expect(risingWords(t, spellOf('5.1', 'conjure-animals'))).toBeUndefined();
    expect(risingWords(t, spellOf('5.1', 'fireball'))).toBeUndefined();
  });

  it('says how many things life is put into by each edition: ten, or as many as its caster is good at that', () => {
    const [older, newer] = (['5.1', '5.2.1'] as const).map((edition) =>
      risingWords(t, spellOf(edition, 'animate-objects'))
    );
    expect(older).toContain('10');
    expect(newer).not.toBe(older);
    expect([older, newer].every((said) => said?.includes('120フィート'))).toBe(true);
  });

  it('says how they are led, what becomes of them after, and what nobody has power over', () => {
    const of = (id: string, way?: string) => ledWords(t, spellOf('5.1', id, way)).length;
    expect([of('create-undead', 'raise'), of('conjure-elemental', 'from-fire'), of('giant-insect', 'spider')]).toEqual([
      3, 2, 1,
    ]);
    expect(ledWords(t, spellOf('5.1', 'conjure-elemental'))[0]).toContain('10フィート四方');
    expect(ledWords(t, spellOf('5.2.1', 'summon-dragon'))).toHaveLength(1);
    expect(ledWords(t, spellOf('5.1', 'gate', 'names'))[0]).toContain('立ち去る');
    expect(ledWords(t, spellOf('5.1', 'fireball'))).toEqual([]);
    expect(ledWords(t, spellOf('5.1', 'gate')).some((said) => said.startsWith('feature.'))).toBe(false);
  });
});

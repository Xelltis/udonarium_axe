import { settledAnew, type SettlingRow, settlingRowsOf } from '@axe/application/adventure/foe-settling';
import { RulesWords } from '@axe/application/adventure/rules-words';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

const ja = createSyncTranslate('ja');

function rowsOf(edition: RulesEdition, id: string, written?: string): SettlingRow[] {
  const shelf = rulesShelf(edition);
  return settlingRowsOf(shelf.monster(id), written, new RulesWords(ja, rulesNames(), shelf.spellOf), ja);
}
const told = (rows: readonly SettlingRow[]) =>
  rows.map(({ label, value, options }) => [label, options.find(({ id }) => id === value)?.label]);
const optionsOf = (rows: readonly SettlingRow[], id: string) =>
  rows.find((row) => row.id === id)!.options.map(({ label }) => label);

describe('settlingRowsOf', () => {
  it('has a row for each thing its book leaves open, with what is so of it now', () => {
    expect(told(rowsOf('5.2.1', 'commoner', 'small+stealth'))).toEqual([
      ['大きさ', '小型'],
      ['習熟している技能', '隠密'],
    ]);
    expect(told(rowsOf('5.2.1', 'half-dragon', 'cold'))).toEqual([['種類', '冷気']]);
    expect(told(rowsOf('5.1', 'giant-rat', 'diseased'))).toEqual([['種類', '病気を持つ']]);
    expect(told(rowsOf('5.2.1', 'djinni', 'wishes'))).toEqual([
      ['願いの呪文', '知っている（ほかの者の願いを3回かなえる）'],
    ]);
    expect(told(rowsOf('5.2.1', 'djinni'))).toEqual([['願いの呪文', '知らない']]);
    expect(rowsOf('5.2.1', 'ogre')).toEqual([]);
  });

  it('has as many rows of languages as it may have, none picked yet left blank, and none offered twice', () => {
    const rows = rowsOf('5.2.1', 'mage', 'elvish+orc');
    expect(told(rows).slice(1)).toEqual([
      ['ほかに分かる言語1', 'エルフ語'],
      ['ほかに分かる言語2', 'オーク語'],
      ['ほかに分かる言語3', 'なし'],
    ]);
    expect(optionsOf(rows, 'tongue.0')).toEqual(expect.arrayContaining(['なし', 'エルフ語']));
    expect(optionsOf(rows, 'tongue.0')).not.toContain('オーク語');
    expect(optionsOf(rows, 'tongue.2')).not.toContain('エルフ語');
    expect(optionsOf(rows, 'tongue.0')).not.toContain('共通語');
  });

  it('has room for one more language each time, up to eight, for one that may have any number', () => {
    const many = ['elvish', 'orc', 'giant', 'goblin', 'halfling', 'dwarvish', 'gnomish', 'draconic', 'infernal'];
    const rows = (count: number) => rowsOf('5.1', 'skeleton', many.slice(0, count).join('+')).length;
    expect([rows(1), rows(2), rows(7), rows(8), rows(9)]).toEqual([2, 3, 8, 8, 8]);
    expect(told(rowsOf('5.1', 'skeleton'))).toEqual([
      ['ほかに分かる言語1', '共通語'],
      ['ほかに分かる言語2', 'なし'],
    ]);
  });
});

describe('settledAnew', () => {
  const anew = (id: string, written: string, row: string, picked: string, edition: RulesEdition = '5.2.1'): string =>
    settledAnew(rulesShelf(edition).monster(id), written, row, picked);

  it('writes what was picked and leaves the rest as it was', () => {
    expect(anew('commoner', 'small+stealth', 'size', 'medium')).toBe('medium+stealth');
    expect(anew('commoner', 'small+stealth', 'skill', 'arcana')).toBe('small+arcana');
    expect(anew('half-dragon', 'cold', 'kind', 'fire')).toBe('fire');
    expect(anew('djinni', 'no-wishes', 'wishes', 'knows')).toBe('wishes');
    expect(anew('djinni', 'wishes', 'wishes', '')).toBe('no-wishes');
  });

  it('puts a language in the place of another, after them, or takes one away', () => {
    expect(anew('mage', 'medium+elvish+orc', 'tongue.0', 'giant')).toBe('medium+giant+orc');
    expect(anew('mage', 'medium+elvish+orc', 'tongue.2', 'giant')).toBe('medium+elvish+orc+giant');
    expect(anew('mage', 'medium+elvish+orc', 'tongue.0', '')).toBe('medium+orc');
    expect(anew('zombie', 'orc', 'tongue.0', '')).toBe('none');
  });
});

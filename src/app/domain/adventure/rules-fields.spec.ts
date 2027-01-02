import { ObjectStore } from '@axe/core/sync/object-store';
import {
  markRulesField,
  markRulesSection,
  rulesFieldOf,
  rulesFieldsOf,
  rulesSectionsOf,
  unmarkRulesField,
} from '@axe/domain/adventure/rules-fields';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { afterEach, describe, expect, it } from 'vitest';

describe('what the rules read of a sheet', () => {
  const store = ObjectStore.instance;

  afterEach(() => {
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  function pieceWith(...names: string[]): [GameCharacter, ...DataElement[]] {
    const piece = GameCharacter.create('勇者', 1, '');
    const section = DataElement.create('能力', '', {});
    piece.detailDataElement!.appendChild(section);
    return [piece, ...names.map((name) => section.appendChild(DataElement.create(name, 1, {}))!)];
  }

  const readFor = (piece: GameCharacter) =>
    Object.fromEntries([...rulesFieldsOf(piece)].map(([field, item]) => [field, item.name]));

  it('is the first item marked for a number, and one item may be marked for several', () => {
    const [piece, reflex, guard] = pieceWith('反射', '防御');
    markRulesField(reflex, 'ac');
    markRulesField(reflex, 'initiative');
    markRulesField(reflex, 'ac');
    markRulesField(guard, 'ac');
    expect(reflex.getAttribute('cs-rules-field')).toBe('ac initiative');
    expect(readFor(piece)).toEqual({ ac: '反射', initiative: '反射' });

    unmarkRulesField(reflex, 'ac');
    unmarkRulesField(reflex, 'speed');
    expect(readFor(piece)).toEqual({ ac: '防御', initiative: '反射' });
    unmarkRulesField(reflex, 'initiative');
    expect(reflex.getAttribute('cs-rules-field')).toBe('');
    expect(rulesFieldOf(piece, 'initiative')).toBeNull();
  });

  it('is found again once a sheet has changed: an item marked, put on, taken off or renamed', () => {
    const [piece, reflex] = pieceWith('反射');
    markRulesField(reflex, 'ac');
    const first = rulesFieldsOf(piece);
    expect(rulesFieldsOf(piece)).toBe(first);

    markRulesField(reflex, 'speed');
    expect(readFor(piece)).toEqual({ ac: '反射', speed: '反射' });
    const late = DataElement.create('体力', 1, {});
    markRulesField(late, 'hp');
    reflex.parent!.appendChild(late);
    expect(readFor(piece)).toMatchObject({ hp: '体力' });
    late.destroy();
    expect(readFor(piece)).toEqual({ ac: '反射', speed: '反射' });
  });

  it('is no section, be it written out from the rules or lent, and the two are told apart', () => {
    const [piece] = pieceWith();
    const [written, lent] = ['行動', 'ダンジョン探索'].map((name) =>
      piece.detailDataElement!.appendChild(DataElement.create(name, '', {}))!
    );
    markRulesSection(written);
    markRulesSection(lent, 'lent');
    expect([rulesSectionsOf(piece), rulesSectionsOf(piece, 'lent')]).toEqual([[written], [lent]]);
    expect(rulesFieldsOf(piece).size).toBe(0);
  });
});

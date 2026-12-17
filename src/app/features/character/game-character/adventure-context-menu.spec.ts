import { buildAdventureContextMenu } from '@axe/features/character/game-character/adventure-context-menu';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

describe('buildAdventureContextMenu', () => {
  const t = createSyncTranslate('ja');
  const namesOf = (asked: Parameters<typeof buildAdventureContextMenu>[0]) =>
    buildAdventureContextMenu(asked, { actsByItself: () => undefined, sneaks: () => undefined }, t).map(
      ({ name }) => name
    );

  it('asks of a foe whether a hand plays it, and of one of the party whether it sees to itself', () => {
    const names = [
      { isFoe: true, actsByItself: true },
      { isFoe: true, actsByItself: false },
      { isFoe: false, actsByItself: false },
      { isFoe: false, actsByItself: true },
    ].map((hand) => namesOf({ hand, sneaks: null }));
    expect(names).toEqual([
      ['☐ この敵は手で動かす'],
      ['☑ この敵は手で動かす'],
      ['☐ おまかせ（自動で動く）'],
      ['☑ おまかせ（自動で動く）'],
    ]);
  });

  it('offers one of the party to go quietly after it, where that is to be said at all', () => {
    const hand = { isFoe: false, actsByItself: false };
    expect(namesOf({ hand, sneaks: false })).toEqual(['☐ おまかせ（自動で動く）', '☐ 隠れて進む']);
    expect(namesOf({ hand, sneaks: true })).toEqual(['☐ おまかせ（自動で動く）', '☑ 隠れて進む']);
    expect(namesOf({ hand: null, sneaks: true })).toEqual(['☑ 隠れて進む']);
  });

  it('turns it the other way round as it is pressed', () => {
    const set = { actsByItself: vi.fn(), sneaks: vi.fn() };
    const press = (asked: Parameters<typeof buildAdventureContextMenu>[0], at: number) =>
      buildAdventureContextMenu(asked, set, t)[at].action?.();
    press({ hand: { isFoe: true, actsByItself: true }, sneaks: null }, 0);
    press({ hand: { isFoe: false, actsByItself: false }, sneaks: false }, 0);
    expect(set.actsByItself.mock.calls).toEqual([[false], [true]]);
    press({ hand: { isFoe: false, actsByItself: false }, sneaks: false }, 1);
    press({ hand: { isFoe: false, actsByItself: false }, sneaks: true }, 1);
    expect(set.sneaks.mock.calls).toEqual([[true], [false]]);
  });

  it('offers nothing for a piece this seat has no say in', () => {
    expect(namesOf({ hand: null, sneaks: null })).toEqual([]);
  });
});

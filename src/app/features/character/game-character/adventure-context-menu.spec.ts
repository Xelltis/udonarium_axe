import { buildAdventureContextMenu } from '@axe/features/character/game-character/adventure-context-menu';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

describe('buildAdventureContextMenu', () => {
  const t = createSyncTranslate('ja');

  it('asks of a foe whether a hand plays it, and of one of the party whether it sees to itself', () => {
    const names = [
      { isFoe: true, actsByItself: true },
      { isFoe: true, actsByItself: false },
      { isFoe: false, actsByItself: false },
      { isFoe: false, actsByItself: true },
    ].map((hand) => buildAdventureContextMenu(hand, () => undefined, t).map(({ name }) => name));
    expect(names).toEqual([
      ['☐ この敵は手で動かす'],
      ['☑ この敵は手で動かす'],
      ['☐ おまかせ（自動で動く）'],
      ['☑ おまかせ（自動で動く）'],
    ]);
  });

  it('turns it the other way round as it is pressed', () => {
    const set = vi.fn();
    buildAdventureContextMenu({ isFoe: true, actsByItself: true }, set, t)[0].action?.();
    buildAdventureContextMenu({ isFoe: false, actsByItself: false }, set, t)[0].action?.();
    expect(set.mock.calls).toEqual([[false], [true]]);
  });

  it('offers nothing for a piece this seat has no say in', () => {
    expect(buildAdventureContextMenu(null, () => undefined, t)).toEqual([]);
  });
});

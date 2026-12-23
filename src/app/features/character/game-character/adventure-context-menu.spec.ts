import { buildAdventureContextMenu } from '@axe/features/character/game-character/adventure-context-menu';
import { createSyncTranslate } from '@axe/testing/transloco-testing';

describe('buildAdventureContextMenu', () => {
  const t = createSyncTranslate('ja');
  type Asked = Parameters<typeof buildAdventureContextMenu>[0];
  const NOTHING = {
    actsByItself: () => undefined,
    sneaks: () => undefined,
    recall: () => undefined,
    hasLair: () => undefined,
    settle: () => undefined,
    bury: () => undefined,
    quell: () => undefined,
    inspire: () => undefined,
    handOn: () => undefined,
  };
  const PLAIN = {
    isAway: false,
    imprisonedTill: null,
    hasLair: null,
    maySettle: false,
    rises: null,
    mayInspire: false,
    handsOnTo: [],
  };
  type Told = Pick<Asked, 'hand' | 'sneaks'> & Partial<Asked>;
  const namesOf = (asked: Told) =>
    buildAdventureContextMenu({ ...PLAIN, ...asked }, NOTHING, t).map(({ name }) => name);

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
    const set = { ...NOTHING, actsByItself: vi.fn(), sneaks: vi.fn() };
    const press = (asked: Told, at: number) => buildAdventureContextMenu({ ...PLAIN, ...asked }, set, t)[at].action?.();
    press({ hand: { isFoe: true, actsByItself: true }, sneaks: null }, 0);
    press({ hand: { isFoe: false, actsByItself: false }, sneaks: false }, 0);
    expect(set.actsByItself.mock.calls).toEqual([[false], [true]]);
    press({ hand: { isFoe: false, actsByItself: false }, sneaks: false }, 1);
    press({ hand: { isFoe: false, actsByItself: false }, sneaks: true }, 1);
    expect(set.sneaks.mock.calls).toEqual([[true], [false]]);
  });

  it('offers to call one back that is on another plane, and nothing else of it', () => {
    const recall = vi.fn();
    const hand = { isFoe: false, actsByItself: false };
    const asked = { ...PLAIN, hand, sneaks: false, isAway: true };
    const menu = buildAdventureContextMenu(asked, { ...NOTHING, recall }, t);
    expect(menu.map(({ name }) => name)).toEqual(['別の次元から呼び戻す']);
    menu[0].action?.();
    expect(recall).toHaveBeenCalledOnce();
  });

  it('offers to free one a spell imprisons, told of with what is to end that where that was said', () => {
    const recall = vi.fn();
    const hand = { isFoe: true, actsByItself: true };
    const asked = { ...PLAIN, hand, sneaks: null, imprisonedTill: '双子の月が重なる' };
    const menu = buildAdventureContextMenu(asked, { ...NOTHING, recall }, t);
    expect(menu.map(({ name }) => name)).toEqual(['☐ この敵は手で動かす', expect.stringContaining('双子の月が重なる')]);
    menu[1].action?.();
    expect(recall).toHaveBeenCalledOnce();
    const [untold] = namesOf({ hand: null, sneaks: null, imprisonedTill: '' });
    expect(untold).toBe(t('feature.dungeonRun.menu.free'));
    expect(namesOf({ hand: null, sneaks: null, imprisonedTill: null })).toEqual([]);
  });

  it('offers a foe that has more of some things in its lair to have that on the floor, or no more', () => {
    const hasLair = vi.fn();
    const hand = { isFoe: true, actsByItself: true };
    const press = (now: boolean) =>
      buildAdventureContextMenu({ ...PLAIN, hand, sneaks: null, hasLair: now }, { ...NOTHING, hasLair }, t)[1];
    expect([press(true).name, press(false).name]).toEqual(['☑ この階をすみかにしている', '☐ この階をすみかにしている']);
    for (const now of [true, false]) press(now).action?.();
    expect(hasLair.mock.calls).toEqual([[false], [true]]);
  });

  it('offers a foe its book leaves something open of to have that settled', () => {
    const settle = vi.fn();
    const menu = buildAdventureContextMenu(
      { ...PLAIN, hand: null, sneaks: null, maySettle: true },
      { ...NOTHING, settle },
      t
    );
    expect(menu.map(({ name }) => name)).toEqual([t('feature.dungeonRun.menu.settle')]);
    menu[0].action?.();
    expect(settle).toHaveBeenCalledOnce();
  });

  it('offers one that lies dead and is to rise its burial, where it takes that, and to be kept from rising', () => {
    const [bury, quell] = [vi.fn(), vi.fn()];
    const menu = (rises: 'unburied' | 'due') =>
      buildAdventureContextMenu({ ...PLAIN, hand: null, sneaks: null, rises }, { ...NOTHING, bury, quell }, t);
    expect(menu('unburied').map(({ name }) => name)).toEqual([
      '埋葬した（日が沈むと起き上がる）',
      'もう起き上がらないようにする',
    ]);
    expect(menu('due').map(({ name }) => name)).toEqual(['もう起き上がらないようにする']);
    for (const one of menu('unburied')) one.action?.();
    expect([bury.mock.calls.length, quell.mock.calls.length]).toEqual([1, 1]);
  });

  it('offers nothing for a piece this seat has no say in', () => {
    expect(namesOf({ hand: null, sneaks: null })).toEqual([]);
  });

  it('offers to give one inspiration, and to hand one’s own on to whoever may have it', () => {
    const inspire = vi.fn();
    const handOn = vi.fn();
    const handsOnTo = [
      { mark: 'b-key', name: 'b' },
      { mark: 'c-key', name: 'c' },
    ];
    const asked = { ...PLAIN, hand: null, sneaks: null, mayInspire: true, handsOnTo };
    const [gives, hands, ...rest] = buildAdventureContextMenu(asked, { ...NOTHING, inspire, handOn }, t);
    expect([gives.name, hands.name, hands.subActions?.map(({ name }) => name), rest]).toEqual([
      'ひらめきを与える',
      '自分のひらめきを譲る',
      ['b', 'c'],
      [],
    ]);
    gives.action?.();
    hands.subActions?.[1].action?.();
    expect([inspire.mock.calls, handOn.mock.calls]).toEqual([[[]], [['c-key']]]);
    expect(namesOf({ hand: null, sneaks: null, mayInspire: true })).toEqual(['ひらめきを与える']);
  });
});

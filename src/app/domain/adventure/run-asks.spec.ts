import { askGoingOn, isRunDeed, nthOf, readRunAsk, type RunAsk, type RunDeed } from '@axe/domain/adventure/run-asks';

describe('run-asks', () => {
  const ASK: RunAsk = {
    asked: {
      key: '0/attack/a/a/g/Longsword',
      who: 'a',
      about: { is: 'attack', who: 'a', at: 'g', faces: [4], total: 9, dc: 15, made: false },
      options: [{ id: 'Heroic Inspiration', name: 'Heroic Inspiration', left: 1 }],
    },
    doing: { is: 'order', who: 'a', order: { key: 'action/blow/Longsword', targets: ['g'] } },
    nth: 7,
    tape: [0.15],
    answers: [{ key: 'before', pick: '-' }],
  };

  it('reads back what was written of somebody asked in a fight', () => {
    expect(readRunAsk(JSON.stringify(ASK))).toEqual(ASK);
    for (const doing of [
      { is: 'step', who: 'g' },
      { is: 'open', who: 'g' },
      { is: 'swap', who: 'a' },
    ])
      expect(readRunAsk(JSON.stringify({ ...ASK, doing }))?.doing).toEqual(doing);
  });

  it.each([
    ['nothing', ''],
    ['no ask', JSON.stringify({ ...ASK, asked: undefined })],
    ['nobody asked', JSON.stringify({ ...ASK, asked: { ...ASK.asked, who: 3 } })],
    ['nothing to choose', JSON.stringify({ ...ASK, asked: { ...ASK.asked, options: [{ id: 3 }] } })],
    ['nothing being done', JSON.stringify({ ...ASK, doing: { is: 'order', who: 'a' } })],
    ['no telling when', JSON.stringify({ ...ASK, nth: '7' })],
  ])('makes nothing of a record with %s in it', (_, raw) => {
    expect(readRunAsk(raw)).toBeNull();
  });

  it('leaves out draws no die could have come of, and answers to nothing', () => {
    const raw = JSON.stringify({ ...ASK, tape: [0.5, 1, -1, 'x'], answers: [{ key: 'k' }, ...ASK.answers] });
    expect(readRunAsk(raw)).toMatchObject({ tape: [0.5], answers: ASK.answers });
  });

  it('is going on only while nothing has been done in the fight since', () => {
    const asks = JSON.stringify(ASK);
    const fight = (nth: number) => JSON.stringify({ bands: [], order: ['a'], standing: [], who: 'a', round: 1, nth });
    expect(askGoingOn({ asks, fight: fight(7) })).toEqual(ASK);
    expect(askGoingOn({ asks, fight: fight(8) })).toBeNull();
    expect(askGoingOn({ asks, fight: '' })).toBeNull();
    expect(askGoingOn({ asks: '', fight: fight(7) })).toBeNull();
  });

  const DEEDS: RunDeed[] = [
    { is: 'begin', bands: ['b'], ambush: true, asleep: ['a'] },
    { is: 'join', bands: ['b'], struckAt: true },
    { is: 'harmed', bands: ['b'] },
    { is: 'finish', winner: 'party' },
    { is: 'able' },
    { is: 'walk', from: { a: 3 } },
    { is: 'pass', seconds: 60, rests: true },
    { is: 'fallen', known: { a: 5 } },
    { is: 'look' },
    { is: 'struggle' },
    { is: 'broken' },
    { is: 'tend', times: { a: 1 }, beats: [], next: { who: 'a', order: { key: 'k' } } },
    { is: 'cast', who: 'a', order: { key: 'k' } },
    { is: 'party', doing: 'longRest' },
    { is: 'rest', kind: 'shortRest', at: 'hour', before: { a: { hp: 3, dice: 1 } }, sated: ['a'] },
    { is: 'rest', kind: 'longRest', at: 'comesUpon', from: 9, lay: { a: 3 }, comer: { band: 'b', hour: 2, slept: 5 } },
    { is: 'party', doing: 'unlock', who: 'a', what: '3' },
    { is: 'pass', seconds: 3600, away: 'abroad' },
    { is: 'dread', of: 'apparition', thing: 'f3', whom: ['a', 'b'] },
    { is: 'journey', country: 'swamp', hours: 6 },
    { is: 'journey', country: 'hill', hours: 6, road: true },
    { is: 'journey', country: 'hill', hours: 6, gallop: true },
    { is: 'stay', at: 'begins', days: 4 },
    { is: 'stay', at: 'over', days: 4, lit: { a: 'torch' }, before: { a: { hp: 3, dice: 1 } } },
  ];

  it('reads back whatever is done outside a turn, and what is done after it', () => {
    for (const doing of DEEDS) {
      const ask: RunAsk = { ...ASK, doing, then: [{ is: 'look' }, ASK.doing], nth: -1 };
      expect(readRunAsk(JSON.stringify(ask)), doing.is).toEqual(ask);
      expect(isRunDeed(doing)).toBe(true);
    }
    expect(isRunDeed(ASK.doing)).toBe(false);
  });

  it.each([
    { is: 'begin' },
    { is: 'join', bands: [3] },
    { is: 'finish' },
    { is: 'walk', from: { a: 'b' } },
    { is: 'pass', seconds: '60' },
    { is: 'cast', who: 'a' },
    { is: 'party', who: 'a' },
    { is: 'rest', kind: 'nap', at: 'begins' },
    { is: 'rest', kind: 'shortRest', at: 'soon' },
    { is: 'rest', kind: 'longRest', at: 'comesUpon' },
    { is: 'dread', of: 'taxes', thing: 'f3', whom: ['a'] },
    { is: 'dread', of: 'apparition', whom: ['a'] },
    { is: 'journey', country: 'sea', hours: 6 },
    { is: 'journey', country: 'swamp' },
    { is: 'stay', at: 'over' },
    { is: 'stay', at: 'soon', days: 4 },
    { is: 'something', who: 'a' },
    { is: 'something' },
  ])('makes nothing of a deed that is not all there: $is', (doing) => {
    expect(readRunAsk(JSON.stringify({ ...ASK, doing }))).toBeNull();
  });

  it('is going on with no fight on where none was on as it was asked', () => {
    const asks = JSON.stringify({ ...ASK, doing: { is: 'look' }, nth: nthOf('') });
    expect(askGoingOn({ asks, fight: '' })?.doing).toEqual({ is: 'look' });
    const fight = JSON.stringify({ bands: [], order: ['a'], standing: [], who: 'a', round: 1, nth: 0 });
    expect(askGoingOn({ asks, fight })).toBeNull();
  });
});

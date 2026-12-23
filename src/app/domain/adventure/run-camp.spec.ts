import { readLamp, readRunCamp, type RunCamp, writeRunCamp } from '@axe/domain/adventure/run-camp';

describe('how a party goes about an adventure', () => {
  it('has settled on nothing where nothing is written, as in a room saved before any was', () => {
    expect(readRunCamp('')).toEqual({ watches: {} });
    expect(readRunCamp('not json')).toEqual({ watches: {} });
  });

  it('is read as it was written', () => {
    const camp = { watches: { a: 2, b: -1 }, larder: { opened: 0.5, water: 12, fresh: { food: 41, left: 9000 } } };
    expect(readRunCamp(writeRunCamp(camp))).toEqual(camp);
  });

  it('has nothing in its larder that is no amount of anything, and none that is not there', () => {
    const read = (larder: unknown) => readRunCamp(JSON.stringify({ larder })).larder;
    expect(read({ opened: 3, water: -4, fresh: { food: 5, left: 0 } })).toEqual({ opened: 1, water: 0 });
    expect(read({ opened: 'much' })).toEqual({ opened: 0 });
    expect(read(7)).toBeUndefined();
    expect(readRunCamp(JSON.stringify({ watches: { a: 1 } }))).toEqual({ watches: { a: 1 } });
  });

  it('has all it settled on read as that was written, and nothing there is not among it', () => {
    const camp: RunCamp = {
      watches: {},
      pace: 'slow',
      dark: true,
      errands: { a: 'navigate', b: 'forage' },
      living: 'poor',
      works: { a: 'learn/draconic', b: 'trade' },
      begun: { 'a:learn/draconic': 40 },
      sought: { 'make/wand-of-web': 700_000 },
      lights: { lying: [{ id: 'torch', left: 30, at: 7, by: 'a' }], begun: { candle: [120, 40] } },
      ice: { floor: 2, bears: { '7': 40 } },
    };
    expect(readRunCamp(writeRunCamp(camp))).toEqual(camp);
    const alone: RunCamp = { watches: {}, errands: { a: 'forage' }, works: { a: 'trade' } };
    expect(readRunCamp(writeRunCamp(alone))).toEqual(alone);
    const other = {
      pace: 'hurried',
      dark: 'yes',
      errands: { a: 'sing', b: 4 },
      living: 'royal',
      works: { a: '', b: 4 },
      begun: { x: -1, y: 'much' },
      lights: 'many',
      ice: { floor: 2, bears: { '7': 0 } },
    };
    expect(readRunCamp(JSON.stringify(other))).toEqual({ watches: {} });
    expect(readRunCamp(JSON.stringify({ ice: { floor: 0, bears: { '7': 40 } } })).ice).toBeUndefined();
  });

  it('has a light that is none on the floor nowhere, nor among those begun, and none there where no more is said', () => {
    const read = (lights: unknown) => readRunCamp(JSON.stringify({ lights })).lights;
    const torch = { id: 'torch', left: 30, at: 7, by: 'a' };
    expect(read({})).toEqual({ lying: [], begun: {} });
    const wrong = [
      { ...torch, id: 'sun' },
      { ...torch, left: 0 },
      { ...torch, at: -1 },
      { ...torch, at: 1.5 },
      { ...torch, at: '7' },
      { ...torch, by: 4 },
      null,
    ];
    expect(read({ lying: [...wrong, { ...torch, at: 0, seat: 'x' }, { ...torch, seat: '' }] })?.lying).toEqual([
      { ...torch, at: 0, seat: 'x' },
      torch,
    ]);
    expect(read({ begun: { torch: [30, 0, 'much', 20], candle: [0], lamp: 4, sun: [5] } })?.begun).toEqual({
      torch: [30, 20],
    });
  });

  it('has a light be as it was left: hooded, thrown one way, and come through a gust', () => {
    const lamp = { id: 'bullseye-lantern', left: 3, low: true, way: { x: 0, y: 1 }, braved: 'gust-1' };
    expect(readLamp(lamp)).toEqual(lamp);
    expect(readLamp({ ...lamp, low: false, way: { x: 1 }, braved: 3 })).toEqual({ id: 'bullseye-lantern', left: 3 });
    expect([readLamp({ ...lamp, left: 0 }), readLamp({ ...lamp, id: 'sun' }), readLamp(undefined)]).toEqual([
      null,
      null,
      null,
    ]);
  });
});

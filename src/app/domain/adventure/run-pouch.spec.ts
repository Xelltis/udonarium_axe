import {
  intoPouch,
  outOfPouch,
  putOn,
  readRunPouch,
  type RunPouch,
  takeOff,
  wornBy,
  writeRunPouch,
} from '@axe/domain/adventure/run-pouch';

const NOTHING: RunPouch = { gold: 0, items: {}, worn: {} };

describe('run-pouch', () => {
  it('reads what was written down, and nothing where nothing was or it makes no sense', () => {
    const pouch: RunPouch = { gold: 35, items: { 'potion-of-healing': 2 }, worn: { 'mark-1': ['shield-1'] } };
    expect(readRunPouch(writeRunPouch(pouch))).toEqual(pouch);
    expect(['', undefined, null, '[]', '{oh', '3'].map((raw) => readRunPouch(raw))).toEqual(Array(6).fill(NOTHING));
    expect(
      readRunPouch(
        JSON.stringify({
          gold: 'much',
          items: { a: 0, b: -2, c: '3', d: 1, '': 1.4 },
          worn: { x: 'shield-1', y: [], z: [3, 'shield-1'] },
        })
      )
    ).toEqual({ gold: 0, items: { d: 1, '': 1 }, worn: { z: ['shield-1'] } });
  });

  it('is written as nothing at all where there is nothing in it', () => {
    expect(writeRunPouch(NOTHING)).toBe('');
    expect(writeRunPouch({ ...NOTHING, items: { a: 0 }, worn: { x: [] } })).toBe('');
  });

  it('keeps what a later version put in it', () => {
    expect(readRunPouch('{"gold":1,"items":{"a-thing-of-later":1}}').items).toEqual({ 'a-thing-of-later': 1 });
  });

  it('has what is found put in, and one of a name taken out again', () => {
    const found = intoPouch(intoPouch(NOTHING, { gold: 5, items: ['a', 'b', 'a'] }), { gold: 2, items: [] });
    expect(found).toEqual({ gold: 7, items: { a: 2, b: 1 }, worn: {} });
    expect(outOfPouch(found, 'a')?.items).toEqual({ a: 1, b: 1 });
    expect(outOfPouch(found, 'b')?.items).toEqual({ a: 2 });
    expect([outOfPouch(found, 'c'), outOfPouch(found, 'toString')]).toEqual([null, null]);
  });

  it('has something put on, what was worn in its place going back in, and taken off again', () => {
    const pouch = intoPouch(NOTHING, { gold: 0, items: ['weapon-1/Longsword', 'flame-tongue/Longsword', 'shield-1'] });
    const armed = putOn(putOn(pouch, 'me', 'weapon-1/Longsword')!, 'me', 'shield-1')!;
    expect(armed).toEqual({
      gold: 0,
      items: { 'flame-tongue/Longsword': 1 },
      worn: { me: ['weapon-1/Longsword', 'shield-1'] },
    });
    const fiery = putOn(armed, 'me', 'flame-tongue/Longsword')!;
    expect(wornBy(fiery, 'me')).toEqual(['shield-1', 'flame-tongue/Longsword']);
    expect(fiery.items).toEqual({ 'weapon-1/Longsword': 1 });
    const bare = takeOff(takeOff(fiery, 'me', 'shield-1')!, 'me', 'flame-tongue/Longsword')!;
    expect(readRunPouch(writeRunPouch(bare))).toEqual({ ...pouch, worn: {} });
    expect([putOn(armed, 'me', 'shield-1'), takeOff(armed, 'you', 'shield-1'), wornBy(armed, 'toString')]).toEqual([
      null,
      null,
      [],
    ]);
  });
});

import {
  coinsIn,
  FOCUS_ENDS,
  type GearFocus,
  intoPouch,
  outOfPouch,
  readFocusAsked,
  readRunPouch,
  type RunPouch,
  withCoins,
  wornBy,
  writeFocus,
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

  it('reads a pouch of before anything was told of attunement as one that says nothing of it', () => {
    const old = '{"gold":3,"items":{"weapon-1/Longsword":1},"worn":{"me":["cloak-of-protection"]}}';
    expect(readRunPouch(old)).toEqual({
      gold: 3,
      items: { 'weapon-1/Longsword': 1 },
      worn: { me: ['cloak-of-protection'] },
    });
    expect(writeRunPouch(readRunPouch(old))).toBe(old);
  });

  it('keeps the silver and the copper beside the gold, and the goods, those that are told to be none as well', () => {
    const pouch: RunPouch = {
      gold: 0,
      change: 45,
      items: {},
      worn: {},
      goods: { torch: 3, 'material/ruby-dust': 1500 },
    };
    expect(readRunPouch(writeRunPouch(pouch))).toEqual(pouch);
    const empty: RunPouch = { ...NOTHING, goods: {} };
    expect(readRunPouch(writeRunPouch(empty))).toEqual(empty);
    expect(readRunPouch('{"gold":3}').goods).toBeUndefined();
    const odd = '{"gold":3,"change":140,"goods":{"torch":-1,"rope":"2","sack":1}}';
    expect(readRunPouch(odd)).toMatchObject({ gold: 3, goods: { sack: 1 } });
  });

  it('pays in copper, and gives the change in it', () => {
    const paid = withCoins({ ...NOTHING, gold: 2 }, coinsIn({ gold: 2 }) - 35);
    expect([paid.gold, paid.change]).toEqual([1, 65]);
    expect(withCoins(paid, 200)).toEqual({ ...NOTHING, gold: 2 });
  });

  it('keeps who is attuned to what, under what curse, and for what they rest, and that nobody is attuned at all', () => {
    const pouch: RunPouch = {
      ...NOTHING,
      items: { 'wand-of-fireballs': 2 },
      attuned: { me: ['cloak-of-protection'] },
      cursed: { me: ['sword'] },
      kept: { 'wand-of-fireballs': [{ 'wand-of-fireballs': { used: 3, waits: [60, 90] } }] },
      focus: { me: { id: '?ring', to: 'learn' }, you: { id: 'a b', to: 'attune' } },
      apart: { me: { 'cloak-of-protection': 600 } },
    };
    expect(readRunPouch(writeRunPouch(pouch))).toEqual(pouch);
    const bare: RunPouch = { ...NOTHING, gold: 1, attuned: {} };
    expect(readRunPouch(writeRunPouch(bare))).toEqual(bare);
  });

  it('leaves out of those what makes no sense', () => {
    const read = readRunPouch(
      JSON.stringify({
        cursed: { me: [] },
        kept: {
          a: [{ a: { used: 0, waits: [5] } }, { a: { used: 2, waits: ['x', -1], unused: -3 } }, 7],
          b: [{ b: { used: 1, unused: 40 } }],
          c: [],
        },
        focus: { me: { id: '', to: 'learn' }, you: { id: 'x', to: 'eat' }, her: { id: 'x', to: 'part' } },
        apart: { me: { x: 0, y: 'long' }, you: { x: 5 } },
      })
    );
    expect(read).toEqual({
      ...NOTHING,
      kept: { a: [{ a: { used: 2 } }], b: [{ b: { used: 1, unused: 40 } }] },
      focus: { her: { id: 'x', to: 'part' } },
      apart: { you: { x: 5 } },
    });
  });

  it('writes what somebody is to give a short rest to in one line, and reads it again', () => {
    const asked: GearFocus[] = FOCUS_ENDS.map((to) => ({ id: 'ammunition-1/Arrow of old', to }));
    expect(asked.map((one) => readFocusAsked(writeFocus(one)))).toEqual(asked);
    expect([writeFocus(null), readFocusAsked('-'), readFocusAsked('eat x'), readFocusAsked('learn ')]).toEqual([
      '-',
      null,
      null,
      null,
    ]);
  });

  it('tells what somebody wears, and nothing of whoever wears nothing', () => {
    const pouch: RunPouch = { ...NOTHING, worn: { me: ['shield-1'] } };
    expect(['me', 'you', 'toString'].map((mark) => wornBy(pouch, mark))).toEqual([['shield-1'], [], []]);
  });
});

import {
  namesTeller,
  readWatchHead,
  WATCH_FILE_KIND,
  WATCH_FILE_VERSION,
  withNamesTold,
} from '@axe/domain/replay/watch/watch-file';

describe('telling names as others', () => {
  const tell = (said: string, ...renames: [string, string][]) =>
    (namesTeller(renames.map(([from, to]) => ({ from, to }))) ?? ((same: string) => same))(said);

  it('tells a name wherever it is said, and a name within another as its own', () => {
    expect(tell('アキラとアキラ子', ['アキラ', 'PL1'], ['アキラ子', 'PL2'])).toBe('PL1とPL2');
  });

  it('leaves a longer name told as itself whole', () => {
    expect(tell('アキラとアキラ子', ['アキラ', 'PL1'], ['アキラ子', 'アキラ子'])).toBe('PL1とアキラ子');
  });

  it('does not tell somebody already told as somebody else', () => {
    expect(tell('アキラとPL1', ['アキラ', 'PL1'], ['PL1', 'PL2'])).toBe('PL1とPL2');
  });

  it('takes a name for its letters, whatever they mean elsewhere', () => {
    expect(tell('(^o^)さんと$&', ['(^o^)', '$&'], ['$&', 'PL2'])).toBe('$&さんとPL2');
  });

  it('has nothing to tell where no name is told as another', () => {
    expect(namesTeller([])).toBeNull();
    expect(
      namesTeller([
        { from: 'GM', to: 'GM' },
        { from: ' ', to: 'x' },
      ])
    ).toBeNull();
  });

  it('reaches every word of the file but what ties its parts together and what was told before', () => {
    const file = {
      speaker: 'a',
      identifier: 'a',
      sounds: { a: 'a' },
      deep: [{ text: 'a b', portrait: 'a' }, 3, null],
      pages: [{ lines: ['a'] }],
    };
    expect(withNamesTold(file, namesTeller([{ from: 'a', to: 'PL1' }]))).toEqual({
      speaker: 'PL1',
      identifier: 'a',
      sounds: { a: 'a' },
      deep: [{ text: 'PL1 b', portrait: 'a' }, 3, null],
      pages: [{ lines: ['a'] }],
    });
  });
});

describe('reading what a file says of itself', () => {
  const head = {
    kind: WATCH_FILE_KIND,
    version: WATCH_FILE_VERSION,
    title: '霧の港',
    startedAt: 5,
    lang: 'ja',
    looks: [{ style: 'novel', way: 'wide', entry: 'look.json' }],
    images: { a: 'images/0.webp' },
    sounds: {},
  };

  it('reads one this app wrote', () => {
    expect(readWatchHead(JSON.parse(JSON.stringify(head)))).toEqual(head);
  });

  it('tells one of a later app from what is no replay to be shown', () => {
    expect(readWatchHead({ ...head, version: WATCH_FILE_VERSION + 1 })).toBe('newer');
    for (const other of [null, 3, [], {}, { ...head, kind: 'udonarium-axe-replay' }, { ...head, version: '1' }]) {
      expect(readWatchHead(other)).toBeNull();
    }
    expect(readWatchHead({ ...head, looks: [{ style: 'novel', way: 'sideways', entry: 'x' }, null] })).toBeNull();
  });

  it('makes do without what is missing or not as it should be', () => {
    expect(
      readWatchHead({ ...head, title: 3, startedAt: 'x', lang: null, images: { a: 1, b: 'b' }, sounds: null })
    ).toEqual({
      ...head,
      title: '',
      startedAt: 0,
      images: { b: 'b' },
    });
  });
});

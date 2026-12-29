import {
  DEFAULT_LIST_URL,
  fittingScenarios,
  type ListedScenario,
  listUrlOf,
  NO_WISH,
  readScenarioList,
} from '@axe/domain/scenario-share/scenario-list';

const AT = 'https://someone.github.io/list/index.json';
const HASH = 'ab'.repeat(32);

function listOf(...scenarios: readonly object[]): ListedScenario[] {
  const entries = scenarios.map((entry) => ({ title: 'a', url: 'a.zip', sha256: HASH, ...entry }));
  return readScenarioList(JSON.stringify({ format: 'axe-scenario-list', scenarios: entries }), AT)!;
}

describe('listUrlOf', () => {
  it('is the app’s own list, another the deployment names, or none', () => {
    expect(listUrlOf({})).toBe(DEFAULT_LIST_URL);
    expect(listUrlOf({ scenarios: { url: AT } })).toBe(AT);
    expect(listUrlOf({ scenarios: { url: '' } })).toBeNull();
    expect(listUrlOf({ scenarios: { url: 'http://example.com/list.json' } })).toBeNull();
  });
});

describe('readScenarioList', () => {
  it('reads where each lies from where the list does', () => {
    const [mill, tower] = listOf(
      {
        title: '水車小屋の灯り',
        url: 'mill/mill.zip',
        cover: 'mill/cover.webp',
        size: 500,
        sha256: HASH.toUpperCase(),
      },
      { title: '塔', url: 'https://other.example/tower.zip' }
    );

    expect(mill.link).toEqual({ url: 'https://someone.github.io/list/mill/mill.zip', size: 500, sha256: HASH });
    expect(mill.cover).toBe('https://someone.github.io/list/mill/cover.webp');
    expect(tower.link.url).toBe('https://other.example/tower.zip');
    expect(tower.cover).toBe('');
  });

  it('shows no cover from another site, which looking through the list would ask for it', () => {
    expect(listOf({ cover: 'https://other.example/cover.webp' })[0].cover).toBe('');
  });

  it('passes over one written wrong and keeps the others', () => {
    const titles = listOf(
      { title: 'good' },
      { title: '' },
      { url: 'javascript:alert(1)' },
      { url: 'http://example.com/a.zip' },
      { sha256: 'short' }
    ).map(({ about }) => about.title);

    expect(titles).toEqual(['good']);
  });

  it('is nothing for any other file', () => {
    expect(readScenarioList('<!doctype html>', AT)).toBeNull();
    expect(readScenarioList('{"scenarios":[]}', AT)).toBeNull();
    expect(readScenarioList('null', AT)).toBeNull();
  });
});

describe('fittingScenarios', () => {
  const list = listOf(
    { title: '水車小屋の灯り', summary: '村の夜', players: { min: 2, max: 4 }, minutes: { min: 60, max: 90 } },
    { title: '塔の主は留守', summary: '仕掛けの塔', players: { min: 1, max: 4 }, minutes: { min: 120, max: 180 } },
    { title: 'ＡＢＣ' }
  );
  const titles = (wish: object): string[] =>
    fittingScenarios(list, { ...NO_WISH, ...wish }).map(({ about }) => about.title);

  it('keeps the whole list in its order where nothing is wished for', () => {
    expect(titles({})).toEqual(['水車小屋の灯り', '塔の主は留守', 'ＡＢＣ']);
  });

  it('fits the number who play and the time there is, keeping one that does not say', () => {
    expect(titles({ players: 1 })).toEqual(['塔の主は留守', 'ＡＢＣ']);
    expect(titles({ minutes: 90 })).toEqual(['水車小屋の灯り', 'ＡＢＣ']);
  });

  it('finds every word somewhere in what is said, whichever width it is written in', () => {
    expect(titles({ words: '塔　仕掛け' })).toEqual(['塔の主は留守']);
    expect(titles({ words: 'abc' })).toEqual(['ＡＢＣ']);
    expect(titles({ words: '塔 村' })).toEqual([]);
  });
});

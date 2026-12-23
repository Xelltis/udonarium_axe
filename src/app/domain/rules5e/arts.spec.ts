import { type Art, artOf, type ArtsAsked, type ArtsSheet, idOfArt, taughtArts } from '@axe/domain/rules5e/arts';
import { ChoicesMade, type ClassPicks } from '@axe/domain/rules5e/class-choices';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { rankingOf } from '@axe/domain/rules5e/spell-learning';
import { rulesShelf } from '@axe/testing/rules5e-fights';

const NAMES = ['Alpha', 'Beta’s Way', 'Gamma', 'Delta', 'High One'];

/** A calling taught two of a few arts at its first level and another at each even one, the last from the fourth. */
const SHEET: ArtsSheet = {
  id: 'art',
  names: () => NAMES,
  countAt: (level) => 2 + Math.floor(level / 2),
  open: ({ level, known, chosen }) =>
    NAMES.flatMap((name): Art[] => {
      if (name === 'High One') return level >= 4 && chosen.some((one) => one.name === 'Alpha') ? [{ name }] : [];
      if (name !== 'Gamma') return [{ name }];
      return known.filter(({ level: at }) => at === 0).map(({ id }) => ({ name, of: id }));
    }),
  trades: { '5.2.1': 'better', '5.1': 'alike' },
  bears: ({ name }, chosen) => name === 'Alpha' && chosen.some((one) => one.name === 'High One'),
};

function teach(
  level: number,
  picks: ClassPicks = {},
  more: Partial<ArtsSheet> = {},
  edition: RulesEdition = '5.2.1',
  seed = 'q'
) {
  const made = new ChoicesMade(picks);
  const asked: ArtsAsked = {
    level,
    edition,
    feats: [],
    since: new Map([
      ['light', 1],
      ['fire-bolt', 3],
    ]),
    spells: rulesShelf(edition).spells,
    rank: rankingOf(seed),
  };
  const taken = taughtArts({ ...SHEET, ...more }, asked, made);
  return { taken: taken.map(idOfArt), at: taken.map(({ at }) => at), all: made.all };
}

const optionsOf = ({ all }: ReturnType<typeof teach>, id: string) => all.find((one) => one.id === id)?.of;

describe('what an art goes by among the choices of an adventurer', () => {
  it('is its name, and what it was taken for after that', () => {
    expect(idOfArt({ name: 'Beta’s Way' })).toBe('betas-way');
    expect(idOfArt({ name: 'Gamma', of: 'light' })).toBe('gamma+light');
    expect(artOf('gamma+light', NAMES)).toEqual({ name: 'Gamma', of: 'light' });
    expect(artOf('betas-way', NAMES)).toEqual({ name: 'Beta’s Way' });
    expect(artOf('omega', NAMES)).toBeUndefined();
  });
});

describe('the arts an adventurer is taught', () => {
  it('are as many as its level has it know, each at the level it came to it', () => {
    const { taken, at } = teach(4, { 'art@1.1': 'delta', 'art@1.2': 'alpha', 'art@2.1': 'gamma+light' });
    expect(taken.slice(0, 3)).toEqual(['delta', 'alpha', 'gamma+light']);
    expect(at).toEqual([1, 1, 2, 4]);
    expect(new Set(taken).size).toBe(4);
  });

  it('are those open at the level it is taught them, by what it knows and has by then', () => {
    const one = teach(4, { 'art@1.1': 'alpha' });
    expect(optionsOf(one, 'art@1.1')).toEqual(['alpha', 'betas-way', 'gamma+light', 'delta']);
    expect(optionsOf(one, 'art@4.1')).toEqual(expect.arrayContaining(['high-one', 'gamma+fire-bolt']));
    expect(optionsOf(one, 'art@4.1')).not.toContain('alpha');
    expect(optionsOf(teach(2), 'art@2.1')).not.toContain('gamma+fire-bolt');
  });

  it('may be the same one again for something else, though none is drawn so while there is another', () => {
    const { taken } = teach(4, { 'art@1.1': 'gamma+light', 'art@4.1': 'gamma+fire-bolt' });
    expect(taken).toEqual(expect.arrayContaining(['gamma+light', 'gamma+fire-bolt']));
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']) {
      const drawn = teach(4, {}, {}, '5.2.1', seed).taken.map((id) => id.replace(/\+.*/, ''));
      expect(new Set(drawn).size, seed).toBe(4);
    }
  });

  it('stop where nothing is open any more', () => {
    expect(teach(4, {}, { open: () => [{ name: 'Alpha' }] }).taken).toEqual(['alpha']);
  });

  it('may be put aside for another as a level is gained, for a better one only where that is the rule', () => {
    const picks = { 'art@1.1': 'delta', 'art@1.2': 'alpha', 'art-out@4': 'delta', 'art-in@4': 'high-one' };
    const better = teach(4, picks);
    expect(better.taken).not.toContain('delta');
    expect(better.taken[0]).toBe('high-one');
    expect(better.at[0]).toBe(4);
    const lifted = (edition: RulesEdition) =>
      teach(4, picks, {}, edition).all.find(({ id }) => id === 'art-out@4')?.lifts;
    expect([lifted('5.2.1'), lifted('5.1')]).toEqual([true, undefined]);
    expect(teach(4, picks, { trades: {} }).taken).toContain('delta');
  });

  it('may not be put aside for one that rests on it', () => {
    const picks = { 'art@1.1': 'alpha', 'art@1.2': 'delta', 'art@2.1': 'gamma+light', 'art-in@4': 'high-one' };
    expect(teach(4, { ...picks, 'art-out@4': 'delta' }).taken).toContain('high-one');
    const one = teach(4, { ...picks, 'art@4.1': 'betas-way', 'art-out@4': 'alpha' });
    expect(optionsOf(one, 'art-in@4')).not.toContain('high-one');
    expect(one.taken).not.toContain('high-one');
  });

  it('are kept as long as another of them rests on it', () => {
    const picks = { 'art@1.1': 'alpha', 'art@4.1': 'high-one', 'art-out@5': 'alpha', 'art-in@5': 'delta' };
    const one = teach(5, picks);
    expect(one.taken).toEqual(expect.arrayContaining(['alpha', 'high-one']));
    expect(optionsOf(one, 'art-out@5')).not.toContain('alpha');
    expect(optionsOf(one, 'art-out@4')).toContain('alpha');
  });
});

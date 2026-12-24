import { readRulesKey, writeRulesKey } from '@axe/domain/adventure/rules-key';
import { adventurerOf, choicesOf } from '@axe/domain/rules5e/adventurers';
import {
  asPicks,
  choicesAt,
  type ChoiceSheet,
  ChoicesMade,
  chooseBySheet,
  type ClassPicks,
  openTo,
  optionsAt,
  readPicks,
  sortOfChoice,
  writePicks,
} from '@axe/domain/rules5e/class-choices';
import { rulesShelf } from '@axe/testing/rules5e-fights';

const CHOICES: readonly ChoiceSheet[] = [
  { id: 'order', from: 1, edition: '5.2.1', of: ['guard', 'sage'] },
  { id: 'style', from: 2, edition: '5.1', of: ['bow', 'shield'] },
  { id: 'land', from: 3, edition: '5.2.1', of: ['wood', 'sand', 'ice'] },
];

describe('what an adventurer chooses by its calling', () => {
  it('is asked of nobody before the level it comes at, nor by the other edition', () => {
    expect(choicesAt(CHOICES, 1, '5.2.1').map(({ id }) => id)).toEqual(['order']);
    expect(choicesAt(CHOICES, 3, '5.2.1').map(({ id }) => id)).toEqual(['order', 'land']);
    expect(choicesAt(CHOICES, 20, '5.1').map(({ id }) => id)).toEqual(['style']);
  });

  const madeAt = (level: number, said: ClassPicks = {}, choices = CHOICES): ClassPicks => {
    const made = new ChoicesMade(said);
    chooseBySheet(made, choices, level, '5.2.1');
    return made.picks;
  };

  it('is the first there is of each where nothing was said, and nothing for one yet to come', () => {
    expect(madeAt(3)).toEqual({ order: 'guard', land: 'wood' });
    expect(madeAt(1, { order: 'sage', land: 'ice' })).toEqual({ order: 'sage' });
  });

  it('takes something it does not know for the first there is', () => {
    expect(madeAt(3, { order: 'knight', land: 'moon' })).toEqual({ order: 'guard', land: 'wood' });
  });

  it('is nothing one of its level may not have chosen', () => {
    const choices: ChoiceSheet[] = [
      {
        id: 'form',
        from: 1,
        edition: '5.2.1',
        of: ['rat', 'bear'],
        isOpen: (one, level) => one === 'rat' || level > 4,
      },
    ];
    expect([4, 5].map((level) => madeAt(level, { form: 'bear' }, choices)['form'])).toEqual(['rat', 'bear']);
    expect([4, 5].map((level) => optionsAt(choices[0], level))).toEqual([['rat'], ['rat', 'bear']]);
  });

  it('changes nothing of an adventurer that has said nothing', () => {
    const { spells } = rulesShelf('5.2.1');
    const first = { cleric: { order: 'thaumaturge' }, druid: { order: 'magician' } } as const;
    for (const role of ['cleric', 'druid'] as const) {
      const plain = adventurerOf(role, 9, '5.2.1', { spells, seed: 'a' });
      expect(adventurerOf(role, 9, '5.2.1', { spells, seed: 'a', picks: {} })).toEqual(plain);
      const choice = choicesOf(role).find(({ of }) => (of as readonly string[]).includes(first[role].order))!;
      const said = { [choice.id]: first[role].order };
      expect(adventurerOf(role, 9, '5.2.1', { spells, seed: 'a', picks: said })).not.toEqual(plain);
    }
  });
});

describe('several choices of one thing', () => {
  const form = (nth: number, of: readonly string[]): ChoiceSheet => ({
    id: `form-${nth}`,
    from: 1,
    edition: '5.2.1',
    of,
    group: 'form',
    are: 'creatures',
  });
  const FORMS = [form(1, ['rat', 'cat', 'bat']), form(2, ['cat', 'rat', 'bat'])];
  const madeWith = (said: ClassPicks, choices: readonly ChoiceSheet[] = FORMS): ChoicesMade => {
    const made = new ChoicesMade(said);
    chooseBySheet(made, choices, 1, '5.2.1');
    return made;
  };

  it('come to no two the same where one is only drawn, whichever of them somebody chose', () => {
    expect(madeWith({}).picks).toEqual({ 'form-1': 'rat', 'form-2': 'cat' });
    expect(madeWith({ 'form-1': 'cat' }).picks).toEqual({ 'form-1': 'cat', 'form-2': 'rat' });
    expect(madeWith({ 'form-2': 'rat' }).picks).toEqual({ 'form-1': 'cat', 'form-2': 'rat' });
    expect(madeWith({}).all.map(({ nth, are }) => [nth, are])).toEqual([
      [1, 'creatures'],
      [2, 'creatures'],
    ]);
    const unsettled = [1, 2].map((nth) => form(nth, ['as-carried', 'rat']));
    expect(madeWith({}, unsettled).picks).toEqual({ 'form-1': 'as-carried', 'form-2': 'as-carried' });
    const { all } = madeWith({ 'form-1': 'as-carried' }, unsettled);
    expect(openTo(all[1], all, ({ isSaid }) => isSaid)).toEqual(['as-carried', 'rat']);
  });

  it('leave to each what none of the others keeps, what is only drawn for another being open to it', () => {
    const { all } = madeWith({ 'form-1': 'bat' });
    expect(openTo(all[1], all, ({ isSaid }) => isSaid)).toEqual(['cat', 'rat']);
    expect(openTo(all[0], all, ({ isSaid }) => isSaid)).toEqual(['rat', 'cat', 'bat']);
    expect(openTo(all[0], all, () => true)).toEqual(['rat', 'bat']);
    const made = new ChoicesMade();
    made.makeSome({ id: 'skill', from: 1, of: ['a', 'b', 'c'] }, 2);
    expect(openTo(made.all[1], made.all, ({ isSaid }) => isSaid)).toEqual(['a', 'b', 'c']);
    made.make({ id: 'alone', from: 1, of: ['a', 'b'] });
    expect(openTo(made.all[2], made.all, () => true)).toEqual(['a', 'b']);
  });

  it('are of one sort, at whatever level and whichever of them', () => {
    const ids = ['skills.2', 'expertise@6.1', 'initiate-in@1~5', 'fighting-style'];
    expect(ids.map(sortOfChoice)).toEqual(['skills', 'expertise', 'initiate-in', 'fighting-style']);
  });
});

describe('what is asked as an adventurer is put together', () => {
  it('is what was said as long as that is open, else what is drawn, else the first there is', () => {
    const made = new ChoicesMade({ one: 'b', two: 'z', three: 'z' });
    const of = ['a', 'b', 'c'];
    expect([
      made.make({ id: 'one', from: 1, of, drawn: 'c' }),
      made.make({ id: 'two', from: 1, of, drawn: 'c' }),
      made.make({ id: 'three', from: 1, of, drawn: 'y' }),
      made.make({ id: 'four', from: 1, of: [] }),
    ]).toEqual(['b', 'c', 'a', undefined]);
    expect(made.picks).toEqual({ one: 'b', two: 'c', three: 'a' });
    expect(made.all.map(({ id, isSaid }) => [id, isSaid])).toEqual([
      ['one', true],
      ['two', false],
      ['three', false],
    ]);
  });

  it('comes to no two the same of several of one thing, what is drawn giving way to what was said of another', () => {
    const asked = { id: 'skill', from: 2, of: ['a', 'b', 'c', 'd'] };
    expect(new ChoicesMade().makeSome(asked, 2, ['c', 'a'])).toEqual(['c', 'a']);
    expect(new ChoicesMade({ 'skill.2': 'c' }).makeSome(asked, 2, ['c', 'a'])).toEqual(['a', 'c']);
    expect(new ChoicesMade({ 'skill.1': 'a', 'skill.2': 'a' }).makeSome(asked, 2, ['c', 'a'])).toEqual(['a', 'c']);
    const made = new ChoicesMade();
    expect(made.makeSome(asked, 6)).toEqual(['a', 'b', 'c', 'd']);
    expect(made.all.map(({ id, group, nth, of }) => [id, group, nth, of.length])).toEqual([
      ['skill.1', 'skill', 1, 4],
      ['skill.2', 'skill', 2, 3],
      ['skill.3', 'skill', 3, 2],
      ['skill.4', 'skill', 4, 1],
    ]);
  });
});

describe('what an adventurer chose, written down', () => {
  const picks = {
    'skills.2': 'sleight-of-hand',
    'grows@4': 'scores',
    'initiate-in@1~5': 'fire-bolt',
    'mastered-1': 'a+b',
  };

  it('is read back as it was written, whatever order it was chosen in', () => {
    const written = writePicks(picks);
    expect(written).toBe('grows@4=scores;initiate-in@1~5=fire-bolt;mastered-1=a+b;skills.2=sleight-of-hand');
    expect(readPicks(written)).toEqual(picks);
    expect(writePicks(Object.fromEntries(Object.entries(picks).reverse()))).toBe(written);
    expect(writePicks({})).toBe('');
  });

  it('is nothing where it is written as nothing of the kind', () => {
    for (const written of ['', 'a', 'a=', '=a', 'a=b=c', 'a=b;', 'a=B', 'a/b=c', `a=${'b'.repeat(81)}`]) {
      expect(readPicks(written), written).toBeNull();
    }
    const many = Array.from({ length: 401 }, (_, at) => `a${at}=b`);
    expect(readPicks(many.join(';'))).toBeNull();
    expect(readPicks(many.slice(1).join(';'))).not.toBeNull();
  });

  it('is taken out of something handed over as far as it makes sense', () => {
    expect(asPicks({ ...picks, 'A b': 'c', d: 4, e: '/' })).toEqual(picks);
    for (const other of [null, undefined, 'a=b', ['a'], {}, { a: 1 }]) expect(asPicks(other)).toBeUndefined();
  });

  it('goes with the piece, after the seed that draws the rest', () => {
    const key = { edition: '5.2.1', role: 'cleric', level: 7, seed: 'k2x9', picks: { order: 'thaumaturge' } } as const;
    const written = writeRulesKey(key);
    expect(written).toBe('5.2.1/@cleric/7/k2x9/order=thaumaturge');
    expect(readRulesKey(written)).toEqual(key);
    expect(writeRulesKey({ ...key, picks: {} })).toBe('5.2.1/@cleric/7/k2x9');
    expect(readRulesKey(`${written};`)).toBeNull();
  });
});

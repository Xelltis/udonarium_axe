import { type ChoiceMade, ChoicesMade, type ClassPicks, KEEP } from '@axe/domain/rules5e/class-choices';
import { type LearningAsked, type Learnt, learntSpells } from '@axe/domain/rules5e/learning-spells';
import { RULES_EDITIONS, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import {
  cantripsOf,
  CASTER_ROLES,
  type CasterRole,
  highestSlotOf,
  readyCountOf,
  type SpellReady,
} from '@axe/domain/rules5e/spell-learning';
import { rulesShelf } from '@axe/testing/rules5e-fights';

const LEVELS = Array.from({ length: 20 }, (_, at) => at + 1);

/** What a caster of a level learns, and all it was asked on the way. */
interface Taught extends Learnt {
  asked: readonly ChoiceMade[];
  /** The ids of what it has at hand. */
  has: string[];
}

function learn(
  role: CasterRole,
  level: number,
  edition: RulesEdition,
  picks: ClassPicks = {},
  more: Partial<LearningAsked> = {}
): Taught {
  const made = new ChoicesMade(picks);
  const { spells } = rulesShelf(edition);
  const asked = { role, level, edition, mods: LEVELS.map(() => 3), spells, seed: 'q', given: [], ...more };
  const learnt = learntSpells(asked, made);
  return { ...learnt, asked: made.all, has: learnt.ready.map(({ spell }) => spell) };
}

const idsAsked = ({ asked }: Taught): string[] => asked.map(({ id }) => id);
const offeredFor = ({ asked }: Taught, id: string): readonly string[] => asked.find((one) => one.id === id)?.of ?? [];

describe.each(RULES_EDITIONS)('the spells each caster learns, %s', (edition) => {
  const { spellOf } = rulesShelf(edition);
  const levelsOf = (ids: readonly string[]): number[] => ids.map((id) => spellOf(id)!.level);

  it.each(CASTER_ROLES)('%s learns as many as it may of its own list, within its slots', (role) => {
    for (const seed of ['a', 'k2x9'])
      for (const level of LEVELS) {
        const { ready, has } = learn(role, level, edition, {}, { seed });
        const tag = `${seed} ${level}`;
        expect(new Set(has).size, tag).toBe(ready.length);
        expect(
          ready.filter(({ level: at }) => at === 0),
          tag
        ).toHaveLength(cantripsOf(role, level));
        const top = highestSlotOf(role, level, edition);
        const own = ready.filter((one) => one.level > 0 && !one.isOnlyFree && !one.isFree && !one.isAtWill);
        const more = ready.filter((one) => one.isAtWill && one.isExtra !== true).length;
        expect(own.length + more, tag).toBe(readyCountOf(role, level, edition, 3));
        for (const one of ready) {
          expect(spellOf(one.spell)?.classes, `${tag} ${one.spell}`).toContain(role);
          expect(spellOf(one.spell)?.level, `${tag} ${one.spell}`).toBe(one.level);
          if (!one.isOnlyFree) expect(one.level, `${tag} ${one.spell}`).toBeLessThanOrEqual(top);
        }
      }
  });

  it('gives a warlock one spell of each level from the sixth on, to cast once without a slot', () => {
    const arcana = (level: number) =>
      learn('warlock', level, edition)
        .ready.filter(({ isOnlyFree }) => isOnlyFree)
        .map(({ level: at }) => at);
    expect([10, 11, 13, 15, 17, 20].map(arcana)).toEqual([[], [6], [6, 7], [6, 7, 8], [6, 7, 8, 9], [6, 7, 8, 9]]);
  });

  it('are none of those it was given, and stay what they are as it grows', () => {
    const given = [{ spell: 'cure-wounds', level: 1, isExtra: true }];
    const at = (level: number) => learn('cleric', level, edition, {}, { given }).has;
    for (const level of LEVELS.slice(1)) {
      expect(at(level)).not.toContain('cure-wounds');
      expect(at(level), `${level}`).toEqual(expect.arrayContaining(at(level - 1)));
    }
  });

  it('are in the book of a wizard two for each level beside its first six, with what it has ready among them', () => {
    for (const level of [1, 2, 9]) {
      const { book = [], ready } = learn('wizard', level, edition);
      const evocations = edition === '5.2.1' && level >= 9 ? 5 : 0;
      expect(book, `${level}`).toHaveLength(6 + 2 * (level - 1) + evocations);
      expect(book, `${level}`).toEqual(
        expect.arrayContaining(ready.filter(({ level: at }) => at > 0).map(({ spell }) => spell))
      );
      expect(new Set(book).size).toBe(book.length);
    }
  });

  it('are in the book of an evoker two evocations of the second level at most more, and one with each new level of slot, by the newer rules', () => {
    const evoked = (level: number) =>
      learn('wizard', level, edition).asked.filter(({ id }) => id.startsWith('savant@'));
    const more = [2, 3, 4, 5, 6, 7, 17, 20].map((level) => evoked(level).length);
    expect(more).toEqual(edition === '5.2.1' ? [0, 2, 2, 3, 3, 4, 9, 9] : Array(8).fill(0));
    for (const { of, from } of evoked(20)) {
      expect(new Set(of.map((id) => spellOf(id)?.school))).toEqual(new Set(['evocation']));
      expect(Math.max(...levelsOf(of)), `${from}`).toBeLessThanOrEqual(highestSlotOf('wizard', from, edition));
    }
    for (let level = 2; level <= 20; level++)
      expect(learn('wizard', level, edition).book, `${level}`).toEqual(
        expect.arrayContaining([...learn('wizard', level - 1, edition).book!])
      );
  });

  it('are asked one after another at the level each comes, with nothing open that it has already', () => {
    const bard = learn('bard', 3, edition, { 'spell@1.1': 'sleep', 'spell@1.2': 'bane' });
    expect(bard.has).toEqual(expect.arrayContaining(['sleep', 'bane']));
    expect(offeredFor(bard, 'spell@1.1')).toEqual(expect.arrayContaining(['sleep', 'bane']));
    expect(offeredFor(bard, 'spell@1.2')).not.toContain('sleep');
    expect(offeredFor(bard, 'spell@2.1')).not.toContain('sleep');
    expect(levelsOf(offeredFor(bard, 'spell@2.1')).every((level) => level === 1)).toBe(true);
    expect(levelsOf(offeredFor(bard, 'spell@3.1'))).toContain(2);
    expect(offeredFor(bard, 'cantrip@1.1').every((id) => spellOf(id)?.level === 0)).toBe(true);
  });

  it('do not go by what is said of one that is not open', () => {
    const { has } = learn('bard', 1, edition, { 'spell@1.1': 'fireball', 'spell@1.2': 'knock' });
    expect(has).not.toContain('fireball');
    expect(has).not.toContain('knock');
  });

  it('may be put aside one for another as a level is gained, by those who learn them for good', () => {
    const picks = { 'spell@1.1': 'sleep', 'spell-out@3': 'sleep', 'spell-in@3': 'invisibility' };
    expect(learn('sorcerer', 2, edition, picks).has).toContain('sleep');
    const traded = learn('sorcerer', 3, edition, picks);
    expect(traded.has).not.toContain('sleep');
    expect(traded.has).toContain('invisibility');
    expect(traded.since.get('sleep')).toBe(1);
    expect(traded.since.get('invisibility')).toBe(3);
    const trades = (role: CasterRole) => idsAsked(learn(role, 3, edition)).filter((id) => /-out@3$/.test(id));
    const isNewer = edition === '5.2.1';
    expect(trades('sorcerer')).toEqual(isNewer ? ['cantrip-out@3', 'spell-out@3'] : ['spell-out@3']);
    expect(trades('ranger')).toEqual(isNewer ? [] : ['spell-out@3']);
    expect(trades('cleric')).toEqual(isNewer ? ['cantrip-out@3'] : []);
    expect(trades('wizard')).toEqual([]);
  });

  it('are kept where nobody says one is to go, and nothing is drawn away for another', () => {
    const one = learn('bard', 5, edition);
    const outs = one.asked.filter(({ id }) => id.includes('-out@'));
    expect(outs.length).toBeGreaterThan(0);
    expect(new Set(outs.map(({ value }) => value))).toEqual(new Set([KEEP]));
    expect(idsAsked(one).some((id) => id.includes('-in@'))).toBe(false);
  });
});

describe('what is asked of a caster', () => {
  it('is nothing of the spells one has whatever it likes of after a long rest, by the older rules', () => {
    for (const role of ['cleric', 'druid', 'paladin'] as const) {
      const sorts = (edition: RulesEdition) =>
        new Set(idsAsked(learn(role, 9, edition)).map((id) => id.replace(/@.*/, '')));
      expect(sorts('5.1').has('spell'), role).toBe(false);
      expect(sorts('5.2.1').has('spell'), role).toBe(true);
      expect(learn(role, 9, '5.1').ready.some(({ level }) => level > 0)).toBe(true);
    }
    expect(idsAsked(learn('wizard', 9, '5.1')).some((id) => id.startsWith('prepared'))).toBe(false);
    expect(idsAsked(learn('wizard', 9, '5.2.1')).some((id) => id.startsWith('prepared'))).toBe(true);
  });

  it('is of a wizard only what it has written into its book', () => {
    const one = learn('wizard', 5, '5.2.1', { 'book@1.1': 'sleep', 'prepared@1.1': 'sleep' });
    expect(one.book).toContain('sleep');
    expect(one.has).toContain('sleep');
    for (const { id, of, from } of one.asked.filter(({ id: it }) => it.startsWith('prepared')))
      expect(learn('wizard', from, '5.2.1', { 'book@1.1': 'sleep' }).book, id).toEqual(expect.arrayContaining([...of]));
  });

  it('lets a wizard of the newer rules prepare no spell it has at hand for good beside', () => {
    const picks = { 'mastery-first@18.1': 'sleep', 'book@1.1': 'sleep', 'prepared@1.1': 'sleep' };
    const one = learn('wizard', 18, '5.2.1', picks);
    expect(one.ready.filter(({ spell }) => spell === 'sleep')).toEqual([
      { spell: 'sleep', level: 1, isAtWill: true, isExtra: true },
    ]);
    expect(one.ready.filter(({ isExtra, level }) => !isExtra && level > 0)).toHaveLength(
      readyCountOf('wizard', 18, '5.2.1', 3)
    );
    const prepared = one.asked.filter(({ id }) => id.startsWith('prepared@'));
    expect(prepared.length).toBeGreaterThan(0);
    expect(prepared.some(({ pool }) => pool?.includes('sleep'))).toBe(false);
  });

  it('lets a wizard master only what is cast as an action, by the newer rules', () => {
    const picks = { 'book@1.1': 'shield', 'book@1.2': 'sleep', 'book@3.1': 'misty-step', 'book@3.2': 'invisibility' };
    const open = (edition: RulesEdition, sort: string) =>
      offeredFor(learn('wizard', 18, edition, picks), `mastery-${sort}@18.1`);
    expect(open('5.1', 'first')).toEqual(expect.arrayContaining(['shield', 'sleep']));
    expect(open('5.1', 'second')).toEqual(expect.arrayContaining(['misty-step', 'invisibility']));
    expect(open('5.2.1', 'first')).toContain('sleep');
    expect(open('5.2.1', 'first')).not.toContain('shield');
    expect(open('5.2.1', 'second')).toContain('invisibility');
    expect(open('5.2.1', 'second')).not.toContain('misty-step');
  });

  it('has a wizard of the older rules cast what it mastered at will only as one of those it prepares', () => {
    const one = learn('wizard', 18, '5.1', { 'mastery-first@18.1': 'sleep', 'book@1.1': 'sleep' });
    expect(one.ready.filter(({ spell }) => spell === 'sleep')).toEqual([{ spell: 'sleep', level: 1, isAtWill: true }]);
    expect(one.ready.filter(({ level }) => level > 0)).toHaveLength(readyCountOf('wizard', 18, '5.1', 3));
  });

  it('has two others for the signature of a wizard, cast once each between two rests without a slot', () => {
    for (const edition of RULES_EDITIONS) {
      const picks = {
        'book@5.1': 'fireball',
        'book@5.2': 'haste',
        'signature@20.1': 'fireball',
        'signature@20.2': 'haste',
      };
      const signed = learn('wizard', 20, edition, picks).ready.filter(({ isShort }) => isShort);
      const as = { level: 3, isExtra: true, isFree: true, isShort: true };
      expect(signed).toEqual([
        { spell: 'fireball', ...as },
        { spell: 'haste', ...as },
      ]);
    }
  });

  it('lets a warlock put a spell of its highest aside for another of its level, by the newer rules', () => {
    const picks = { 'arcanum@11.1': 'eyebite', 'arcanum-out@12': 'eyebite', 'arcanum-in@12': 'circle-of-death' };
    const highest = (edition: RulesEdition, level: number) =>
      learn('warlock', level, edition, picks).ready.filter(({ isOnlyFree }) => isOnlyFree);
    const as = { level: 6, isFree: true, isOnlyFree: true };
    expect(highest('5.2.1', 11)).toEqual([{ spell: 'eyebite', ...as }]);
    expect(highest('5.2.1', 12)).toEqual([{ spell: 'circle-of-death', ...as }]);
    expect(highest('5.1', 12)).toEqual([{ spell: 'eyebite', ...as }]);
    const open = offeredFor(learn('warlock', 12, '5.2.1', picks), 'arcanum-in@12');
    expect(new Set(open.map((id) => rulesShelf('5.2.1').spellOf(id)?.level))).toEqual(new Set([6]));
  });
});

describe('what a caster learns beside the spells of its own list', () => {
  const extra = (more: object) => ({ extraAt: { 3: { sort: 'more', count: 2, ...more } } });

  it('counts for none of those its level has it know, and is always ready', () => {
    const plain = learn('bard', 3, '5.1');
    const one = learn('bard', 3, '5.1', { 'more@3.1': 'guidance', 'more@3.2': 'shield' }, extra({}));
    const added = one.ready.filter(({ isExtra }) => isExtra);
    expect(added).toEqual([
      { spell: 'guidance', level: 0, isExtra: true },
      { spell: 'shield', level: 1, isExtra: true },
    ]);
    expect(one.ready).toHaveLength(plain.ready.length + 2);
  });

  it('is of the lists told alone, and cantrips where it is to be those', () => {
    const { spellOf } = rulesShelf('5.2.1');
    const of = (more: object) => offeredFor(learn('paladin', 3, '5.2.1', {}, extra(more)), 'more@3.1');
    const small = of({ lists: ['cleric'], isCantrip: true });
    expect(small.every((id) => spellOf(id)?.level === 0 && spellOf(id)?.classes?.includes('cleric'))).toBe(true);
    expect(small).toContain('sacred-flame');
    const any = of({});
    expect(any.some((id) => !spellOf(id)?.classes?.includes('cleric'))).toBe(true);
    expect(any.every((id) => spellOf(id)!.level <= 1)).toBe(true);
  });

  it('may be put aside for another of the sort alone, where it is one of those that may', () => {
    const picks = { 'more@3.1': 'guidance', 'more-out@4': 'guidance', 'more-in@4': 'light' };
    const of = { lists: ['cleric'], isCantrip: true };
    const at = (more: object) => learn('paladin', 4, '5.2.1', picks, extra({ ...of, ...more }));
    expect(at({}).has).toContain('guidance');
    expect(at({ isTraded: true }).has).not.toContain('guidance');
    expect(at({ isTraded: true }).has).toContain('light');
  });

  it('may go for a spell of its calling where its book says nothing of it, and counts for none of those even so', () => {
    const picks = { 'more@3.1': 'shield', 'spell-out@4': 'shield', 'spell-in@4': 'sleep' };
    const at = (more: object) => learn('bard', 4, '5.1', picks, extra(more));
    expect(at({}).ready).toContainEqual({ spell: 'sleep', level: 1, isExtra: true });
    expect(at({}).has).not.toContain('shield');
    expect(at({}).ready).toHaveLength(learn('bard', 4, '5.1').ready.length + 2);
    expect(offeredFor(at({}), 'spell-out@4')).toContain('shield');
    expect(offeredFor(at({ isTraded: true }), 'spell-out@4')).not.toContain('shield');
    expect(offeredFor(at({ isTraded: true }), 'more-out@4')).toContain('shield');
  });

  it('may be any spell or cantrip for so many of those a bard comes to know at some levels', () => {
    const secretsAt = { 10: 2 };
    const picks = { 'secret@10.1': 'fireball', 'secret@10.2': 'eldritch-blast' };
    const one = learn('bard', 10, '5.1', picks, { secretsAt });
    expect(one.has).toEqual(expect.arrayContaining(['fireball', 'eldritch-blast']));
    const counted = (ready: readonly SpellReady[]) => ready.length;
    expect(counted(one.ready)).toBe(counted(learn('bard', 10, '5.1').ready));
  });

  it('is what other lists open to it from a level on, or a few spells of them', () => {
    const lists = (level: number) =>
      offeredFor(
        learn('bard', level, '5.2.1', {}, { listsAt: (at) => (at >= 10 ? ['wizard'] : []) }),
        `spell@${level}.1`
      );
    expect(lists(9)).not.toContain('fireball');
    expect(lists(10)).toContain('fireball');
    const patron = learn('warlock', 5, '5.1', {}, { wider: ['fireball'] });
    expect(offeredFor(patron, 'spell@5.1')).toContain('fireball');
    expect(offeredFor(learn('warlock', 5, '5.1'), 'spell@5.1')).not.toContain('fireball');
  });
});

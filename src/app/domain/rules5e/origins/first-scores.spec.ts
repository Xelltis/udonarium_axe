import type { ClassPicks } from '@axe/domain/rules5e/class-choices';
import { costOf, raisedBy, raisesOpen } from '@axe/domain/rules5e/origins/first-scores';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { choicesFor, heroOf } from '@axe/testing/rules5e-adventurers';

/** The six scores of a fighter of the first level that chose what is told. */
const scores = (edition: RulesEdition, picks: ClassPicks = {}, seed?: string): readonly number[] =>
  heroOf('fighter', 1, edition, picks, seed).scores;
/** What a fighter was asked by the name of a choice. */
const asked = (edition: RulesEdition, id: string, picks: ClassPicks = {}) =>
  choicesFor('fighter', 1, edition, picks).find((one) => one.id === id);
/** What is said of all six scores bought with points. */
const buys = (...all: number[]): ClassPicks => ({
  'scores-by': 'points',
  ...Object.fromEntries(all.map((score, at) => [`point.${at + 1}`, `${score}`])),
});

describe('the first scores of an adventurer', () => {
  it('are the array laid out as suits its calling, with what its people adds by the older rules', () => {
    expect(scores('5.1')).toEqual([16, 14, 15, 9, 13, 11]);
    expect(scores('5.1', { people: 'half-orc' })).toEqual([17, 13, 15, 8, 12, 10]);
    expect(scores('5.1', { people: 'hill-dwarf' })).toEqual([15, 13, 16, 8, 13, 10]);
    expect(scores('5.1', { people: 'tiefling' })).toEqual([15, 13, 14, 9, 12, 12]);
  });

  it('go to whichever abilities it likes, the highest first', () => {
    const picks = { people: 'half-orc', 'score.1': 'cha', 'score.2': 'int' };
    expect(scores('5.1', picks)).toEqual([15, 10, 13, 14, 8, 15]);
    expect([1, 2, 6].map((nth) => asked('5.1', `score.${nth}`)?.worth)).toEqual([15, 14, 8]);
    expect(asked('5.1', 'score.2', picks)?.of).not.toContain('cha');
  });

  it('are bought for no more than the points there are', () => {
    expect([8, 13, 14, 15, 16, 7].map((score) => costOf(`${score}`))).toEqual([0, 5, 7, 9, undefined, undefined]);
    expect(scores('5.1', { people: 'half-orc', ...buys(15, 15, 15, 8, 8, 8) })).toEqual([17, 15, 16, 8, 8, 8]);
    const all = scores('5.1', { people: 'half-orc', ...buys(15, 15, 15, 15, 8, 8) });
    expect(all).not.toEqual([17, 15, 16, 15, 8, 8]);
    const spent = [all[0] - 2, all[1], all[2] - 1, ...all.slice(3)].reduce((sum, one) => sum + costOf(`${one}`)!, 0);
    expect(spent).toBeLessThanOrEqual(27);
    expect(scores('5.1', { people: 'half-orc', 'scores-by': 'points' })).toEqual([17, 13, 15, 8, 12, 10]);
  });

  it('offer of each ability what the points left beside the rest come to', () => {
    const tens = buys(10, 10, 10, 10, 10, 10);
    expect(asked('5.1', 'point.1', tens)?.of).toEqual(['8', '9', '10', '11', '12', '13', '14', '15']);
    expect(asked('5.1', 'point.4', buys(15, 15, 13, 8, 8, 8))?.of).toEqual(['8', '9', '10', '11', '12']);
    expect(asked('5.1', 'point.4', tens)?.ability).toBe('int');
  });

  it('are rolled of four dice each without the lowest, the same as long as the same one is made', () => {
    const rolled = (seed: string) => scores('5.1', { people: 'half-orc', 'scores-by': 'dice' }, seed);
    expect(rolled('a')).toEqual(rolled('a'));
    const all = Array.from({ length: 60 }, (_, seed) => rolled(`${seed}`));
    expect(new Set(all.map((one) => `${one}`)).size).toBeGreaterThan(55);
    const plain = all.flatMap(([str, dex, con, ...rest]) => [str - 2, dex, con - 1, ...rest]);
    expect([Math.min(...plain) >= 3, Math.max(...plain) <= 18]).toEqual([true, true]);
    const mean = plain.reduce((sum, one) => sum + one) / plain.length;
    expect(mean).toBeGreaterThan(11.7);
    expect(mean).toBeLessThan(12.8);
    for (const [str, dex, con, int, wis, cha] of all)
      expect([str - 2, con - 1, dex, wis, cha, int]).toEqual(
        [str - 2, con - 1, dex, wis, cha, int].sort((a, b) => b - a)
      );
  });
});

describe('what raises the first scores', () => {
  it('is the past by the newer rules: one of its three by two and another by one, or each of them by one', () => {
    const plain = [15, 13, 14, 8, 12, 10];
    const raised = (past: string, how?: string) =>
      scores('5.2.1', { past, ...(how ? { 'past-raises': how } : {}) }).map((one, at) => one - plain[at]);
    expect(raised('soldier')).toEqual([2, 0, 1, 0, 0, 0]);
    expect(raised('soldier', 'dex-str')).toEqual([1, 2, 0, 0, 0, 0]);
    expect(raised('soldier', 'each')).toEqual([1, 1, 1, 0, 0, 0]);
    expect(raised('sage', 'int-wis')).toEqual([0, 0, 0, 2, 1, 0]);
    expect(raised('sage')).toEqual([0, 0, 2, 0, 1, 0]);
    expect(raised('sage', 'str-dex')).toEqual(raised('sage'));
    expect(asked('5.1', 'past-raises')).toBeUndefined();
  });

  it('is any two abilities more for a half-elf, but the one its people raises anyway', () => {
    const plain = [15, 13, 14, 8, 12, 10];
    const raised = (picks: ClassPicks) =>
      scores('5.1', { people: 'half-elf', ...picks }).map((one, at) => one - plain[at]);
    expect(raised({})).toEqual([1, 0, 1, 0, 0, 2]);
    expect(raised({ 'people-raises.1': 'int', 'people-raises.2': 'wis' })).toEqual([0, 0, 0, 1, 1, 2]);
    expect(asked('5.1', 'people-raises.1', { people: 'half-elf' })?.of).toEqual(['str', 'dex', 'con', 'int', 'wis']);
  });

  it('is offered and told by the abilities it raises', () => {
    expect(raisesOpen([0, 1, 2])).toEqual(['each', 'str-dex', 'str-con', 'dex-str', 'dex-con', 'con-str', 'con-dex']);
    expect([raisedBy('each'), raisedBy('con-str')]).toEqual([[], ['con', 'str']]);
  });
});

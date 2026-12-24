import {
  alikeOdds,
  averageBurst,
  averageOf,
  burstOf,
  chanceOfFace,
  diceOf,
  diceText,
  hitChance,
  modeOf,
  moreDice,
  rollD20,
  rollDice,
  saveChance,
} from '@axe/domain/rules5e/rules-dice';
import { rolls } from '@axe/testing/rules5e-fights';

describe('the dice of the rules', () => {
  it('reads dice, dice with something added, and a plain number', () => {
    expect(diceOf('2d6')).toEqual({ count: 2, sides: 6, plus: 0 });
    expect(diceOf('1d8 + 3')).toEqual({ count: 1, sides: 8, plus: 3 });
    expect(diceOf('1d4-1')).toEqual({ count: 1, sides: 4, plus: -1 });
    expect(diceOf('20')).toEqual({ count: 0, sides: 0, plus: 20 });
  });

  it('rolls another die for each that comes up its highest face, and for those so rolled, so many more at most', () => {
    const draw = rolls([8, 8], [3, 8], [8, 8], [8, 8], [8, 8], [8, 8]);
    const burst = burstOf(rollDice('2d8+2', draw), 3, draw);
    expect([burst.faces, burst.total]).toEqual([[8, 3, 8, 8, 8], 37]);
    const low = rollDice('2d8', rolls([7, 8], [3, 8]));
    const top = rollDice('1d8', rolls([8, 8]));
    expect([burstOf(low, 3, rolls([8, 8])), burstOf(top, 0, rolls([8, 8]))]).toEqual([low, top]);
  });

  it('adds what dice that burst come to on the average, no more dice of them than may be rolled', () => {
    expect(averageBurst('1d8', 3)).toBeCloseTo(4.5 / 7);
    expect(averageBurst('1d8', 3, 2)).toBeCloseTo(9 / 7);
    expect(averageBurst('14d8', 1)).toBeCloseTo(4.5);
    expect([averageBurst('1d8', 0), averageBurst('1d8', -1), averageBurst('8', 3)]).toEqual([0, 0, 0]);
  });

  it('reads nothing into what is not dice, an empty text among them', () => {
    expect(diceOf('')).toBeNull();
    expect(diceOf('half')).toBeNull();
    expect(averageOf('')).toBe(0);
  });

  it('knows how likely two or more of the dice thrown are to come up alike', () => {
    expect([
      alikeOdds('3d8'),
      alikeOdds('4d8'),
      alikeOdds('9d8'),
      alikeOdds('1d8'),
      alikeOdds('5'),
      alikeOdds(''),
    ]).toEqual([1 - (8 * 7 * 6) / 8 ** 3, 1 - (8 * 7 * 6 * 5) / 8 ** 4, 1, 0, 0, 0]);
  });

  it('writes dice back the way it read them', () => {
    for (const text of ['2d6', '1d8+3', '1d4-1', '20']) expect(diceText(diceOf(text)!)).toBe(text);
  });

  it('throws the dice twice over for a critical hit, and adds what is added once', () => {
    expect(rollDice('1d8+3', rolls([5, 8], [7, 8]), 2)).toEqual({ sides: 8, faces: [5, 7], plus: 3, total: 15 });
    expect(averageOf('1d8+3', 2)).toBe(12);
  });

  it('never comes to less than nothing', () => {
    expect(rollDice('1d4-3', rolls([1, 4])).total).toBe(0);
  });

  it('adds dice of the same kind and leaves those of another alone', () => {
    expect(moreDice('8d6', '1d6', 2)).toBe('10d6');
    expect(moreDice('2d4+4', '5')).toBe('2d4+9');
    expect(moreDice('2d10', '1d6')).toBe('2d10');
  });

  it('cancels any number of reasons for a roll with any number against it', () => {
    expect(modeOf(3, 1)).toBe('plain');
    expect(modeOf(1, 0)).toBe('advantage');
    expect(modeOf(0, 2)).toBe('disadvantage');
    expect(modeOf(0, 0)).toBe('plain');
  });

  it('takes the better of two with advantage and the worse of two with disadvantage', () => {
    expect(rollD20('advantage', rolls([4, 20], [17, 20])).face).toBe(17);
    expect(rollD20('disadvantage', rolls([4, 20], [17, 20])).face).toBe(4);
    expect(rollD20('plain', rolls([4, 20])).faces).toEqual([4]);
  });

  it('never hits more surely than a 2 or less surely than a 20', () => {
    expect(hitChance(30, 10, 'plain')).toBeCloseTo(0.95);
    expect(hitChance(-10, 30, 'plain')).toBeCloseTo(0.05);
    expect(hitChance(5, 15, 'plain')).toBeCloseTo(0.55);
    expect(hitChance(5, 15, 'advantage')).toBeCloseTo(1 - 0.45 ** 2);
  });

  it('gives a save no face of its own', () => {
    expect(saveChance(10, 10, 'plain')).toBe(1);
    expect(saveChance(0, 25, 'plain')).toBe(0);
    expect(chanceOfFace(11, 'disadvantage')).toBeCloseTo(0.25);
  });
});

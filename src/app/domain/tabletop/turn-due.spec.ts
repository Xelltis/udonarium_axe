import { readTurnHours, turnDueAt, turnLeft } from '@axe/domain/tabletop/turn-due';
import { turnStartMark } from '@axe/domain/tabletop/turn-state';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe('how long a turn is given', () => {
  it('ends so many hours after the turn of whoever has it began', () => {
    const mark = turnStartMark('mina', 10 * HOUR);
    expect(turnDueAt(mark, 'mina', 24)).toBe(34 * HOUR);
    expect(turnDueAt(mark, 'mina', 0)).toBeNull();
    expect(turnDueAt(mark, 'noa', 24)).toBeNull();
    expect(turnDueAt('', '', 24)).toBeNull();
  });

  it('is told in the largest unit there is one of, before its end and past it', () => {
    const at = 100 * HOUR;
    expect(turnLeft(at, at - 10)).toEqual({ isOver: false, unit: 'minutes', count: 1 });
    expect(turnLeft(at, at - 59 * MINUTE)).toEqual({ isOver: false, unit: 'minutes', count: 59 });
    expect(turnLeft(at, at - 25 * HOUR)).toEqual({ isOver: false, unit: 'hours', count: 25 });
    expect(turnLeft(at, at - 72 * HOUR)).toEqual({ isOver: false, unit: 'days', count: 3 });
    expect(turnLeft(at, at + 90 * MINUTE)).toEqual({ isOver: true, unit: 'hours', count: 1 });
  });

  it('is one of the lengths there are, or none', () => {
    expect(['24', 24, 5, 'x', undefined].map(readTurnHours)).toEqual([24, 24, 0, 0, 0]);
  });
});

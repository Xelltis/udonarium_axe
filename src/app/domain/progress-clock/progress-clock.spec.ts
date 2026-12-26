import {
  clockNamed,
  clockSegmentPaths,
  inClockOrder,
  MAX_CLOCK_SEGMENTS,
  MIN_CLOCK_SEGMENTS,
  ProgressClock,
} from '@axe/domain/progress-clock/progress-clock';

function clockOf(fields: Partial<ProgressClock>, identifier?: string): ProgressClock {
  return Object.assign(new ProgressClock(identifier), fields);
}

describe('ProgressClock', () => {
  it('keeps its segments and what is filled of them within the limits, whatever was handed over', () => {
    const read = (segments: unknown, filled: unknown) => {
      const clock = clockOf({ segments: segments as number, filled: filled as number });
      return [clock.size, clock.progress, clock.isFull];
    };

    expect(read(6, 2)).toEqual([6, 2, false]);
    expect(read(4, 9)).toEqual([4, 4, true]);
    expect(read(500, -3)).toEqual([MAX_CLOCK_SEGMENTS, 0, false]);
    expect(read(0, 1)).toEqual([MIN_CLOCK_SEGMENTS, 1, false]);
    expect(read('eight', 'some')).toEqual([6, 0, false]);
  });

  it('stands in order, those made at one moment by their identifiers', () => {
    const last = clockOf({ order: 2 }, 'a');
    const second = clockOf({ order: 1 }, 'c');
    const first = clockOf({ order: 1 }, 'b');

    expect(inClockOrder([last, second, first])).toEqual([first, second, last]);
  });

  it('is found by its name with the ends trimmed, the first in order where several go by it', () => {
    const later = clockOf({ name: '警備', order: 2 });
    const sooner = clockOf({ name: ' 警備 ', order: 1 });
    const nameless = clockOf({ name: '', order: 0 });

    expect(clockNamed([later, sooner, nameless], '警備 ')).toBe(sooner);
    expect(clockNamed([later, sooner, nameless], '儀式')).toBeNull();
    expect(clockNamed([later, sooner, nameless], ' ')).toBeNull();
  });

  it('is drawn as as many wedges as it has segments, clockwise from the top', () => {
    const paths = clockSegmentPaths(4, 32, 20);

    expect(paths).toHaveLength(4);
    expect(paths[0]).toBe('M32 32L32.00 12.00A20 20 0 0 1 52.00 32.00Z');
    expect(paths[3].endsWith('32.00 12.00Z')).toBe(true);
  });
});

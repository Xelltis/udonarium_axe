import { progressClockLookOf } from '@axe/features/widgets/progress-clock/progress-clock-look';

describe('progressClockLookOf', () => {
  it('leaves naming it and putting it away to the head of the dock, and stands everything in one row in a band', () => {
    const [floating, column, band] = [
      progressClockLookOf(null),
      progressClockLookOf('left'),
      progressClockLookOf('bottom'),
    ];

    expect([floating, column, band].map((look) => look.close)).toEqual(['inline-flex', 'hidden', 'hidden']);
    expect(column.columns).toContain('auto-fill');
    expect(band.box).toContain('flex-row');
    expect(progressClockLookOf('right')).toBe(column);
    expect(progressClockLookOf('top')).toBe(band);
  });
});

import { fromDayField, toDayField } from '@axe/features/campaign/campaign-day';

describe('the day of a session as a date field holds it', () => {
  it('stays the same day there and back', () => {
    expect(toDayField(fromDayField('2026-12-29')!)).toBe('2026-12-29');
    expect(fromDayField('')).toBeNull();
    expect(fromDayField('29/12/2026')).toBeNull();
  });
});

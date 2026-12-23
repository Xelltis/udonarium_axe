import { adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import { climeOf, DAYS_TO_ACCLIMATE, type PlaceSettled } from '@axe/domain/adventure/run-clime';
import { DAY_S, RUN_DAWN_S } from '@axe/domain/adventure/run-time';

describe('what the place of an adventure is like', () => {
  const PLAIN: PlaceSettled = { climate: 'place', altitude: 'low', dry: false };
  const caverns = adventureZoneOf('caverns');
  const keep = adventureZoneOf('keep');

  it('goes by the zone it is in, where nothing else was settled on', () => {
    expect(climeOf(PLAIN, caverns, RUN_DAWN_S)).toEqual({ heat: true });
    for (const id of ['cathedral', 'catacombs', 'keep'])
      expect(climeOf(PLAIN, adventureZoneOf(id), RUN_DAWN_S)).toBeUndefined();
  });

  it('goes by what was settled on, whatever the zone', () => {
    expect(climeOf({ ...PLAIN, climate: 'mild' }, caverns, RUN_DAWN_S)).toBeUndefined();
    expect(climeOf({ ...PLAIN, climate: 'cold' }, caverns, RUN_DAWN_S)).toEqual({ cold: true });
    expect(climeOf({ ...PLAIN, climate: 'heat', dry: true }, keep, RUN_DAWN_S)).toEqual({ heat: true, dry: true });
  });

  it('has the party get used to a height in a month, and never to the highest', () => {
    expect(DAYS_TO_ACCLIMATE).toBe(30);
    const month = RUN_DAWN_S + DAYS_TO_ACCLIMATE * DAY_S;
    const high: PlaceSettled = { ...PLAIN, altitude: 'high' };
    expect(climeOf(high, keep, month - 1)).toEqual({ heights: true });
    expect(climeOf(high, keep, month)).toBeUndefined();
    expect(climeOf({ ...PLAIN, altitude: 'highest' }, keep, month)).toEqual({ heights: 'highest' });
  });
});

import type { PlacesPut } from '@axe/domain/rules5e/hand-places';
import { placesSaidOf, type PlacesTold } from '@axe/features/dungeon-run/turn-hand-band/places-words';

const FIT: PlacesPut = {
  what: 'light',
  asked: { most: 4, apart: 20 },
  taken: { cells: [], caught: [] },
  stray: [],
  missing: 0,
  isFit: true,
};

/** What is told of the places, by the keys it is told with. */
function saidOf(told: Partial<{ [name in keyof PlacesTold]: ReturnType<PlacesTold[name]> }>) {
  const now = { isPutting: true, points: [3], most: 4, isFull: false, so: FIT, ...told };
  const places = Object.fromEntries(Object.entries(now).map(([name, value]) => [name, () => value]));
  return placesSaidOf(places as unknown as PlacesTold, (key, params) =>
    [key, ...Object.values(params ?? {})].join(' ')
  );
}

describe('placesSaidOf', () => {
  it('says nothing where none are put', () => {
    expect([saidOf({ isPutting: false }), saidOf({ so: null })]).toEqual([null, null]);
  });

  it('says what a press does next, by how many there are', () => {
    expect([[], [3], [3, 4]].map((points) => saidOf({ points })?.hint)).toEqual([
      'choosePlace',
      'places.more',
      'places.more',
    ]);
    expect(saidOf({ points: [1, 2, 3, 4], isFull: true })).toEqual({
      hint: 'places.full',
      count: 'places.count places.light 4 4',
      stop: '',
    });
  });

  it('says that one is too far from the rest, and how near it is to be', () => {
    expect(saidOf({ points: [1, 9], so: { ...FIT, stray: [1, 9], isFit: false } })).toMatchObject({
      count: 'places.count places.light 2 4',
      stop: 'places.apart places.light 20',
    });
    expect(saidOf({ points: [1, 2, 9], so: { ...FIT, stray: [9], isFit: false } })?.stop).toBe(
      'places.apart places.light 20'
    );
  });
});

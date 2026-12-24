import {
  BATTLEFIELD_COMPOSITION_IDS,
  BATTLEFIELD_COMPOSITIONS,
  battlefieldCompositionOf,
  isAllTown,
  mayHaveHarbour,
  settleBattlefieldRequest,
} from '@axe/domain/tabletop/battlefield/battlefield-request';
import { GridType } from '@axe/domain/tabletop/grid-type';

describe('the makeup of a battlefield', () => {
  it.each(BATTLEFIELD_COMPOSITION_IDS)('is told by name while nothing of it is changed, as %s', (id) => {
    expect(battlefieldCompositionOf({ ...BATTLEFIELD_COMPOSITIONS[id] })).toBe(id);
  });

  it('is none of the named ones once an amount is changed', () => {
    expect(battlefieldCompositionOf({ ...BATTLEFIELD_COMPOSITIONS.coast, forest: 'many' })).toBeNull();
  });

  it('has a harbour only where there are a town and a sea, and is named as laid without one', () => {
    const { coast, lake, port, town } = BATTLEFIELD_COMPOSITIONS;

    expect([port, coast, town, lake].map(mayHaveHarbour)).toEqual([true, true, false, false]);
    expect(battlefieldCompositionOf({ ...town, harbour: true })).toBe('town');
    expect(battlefieldCompositionOf({ ...coast, harbour: true })).toBeNull();
  });

  it('is all town only where nothing but towns is asked for', () => {
    expect(isAllTown(BATTLEFIELD_COMPOSITIONS.town)).toBe(true);
    expect(isAllTown({ ...BATTLEFIELD_COMPOSITIONS.town, forest: 'few' })).toBe(false);
    expect(isAllTown({ ...BATTLEFIELD_COMPOSITIONS.town, towns: 0 })).toBe(false);
  });
});

describe('settleBattlefieldRequest', () => {
  it('fills in what was left out and holds the size and the relief to their limits', () => {
    const makeup = BATTLEFIELD_COMPOSITIONS.fort;

    expect(settleBattlefieldRequest({ makeup, size: 500, relief: 50, seed: 3 })).toEqual({
      makeup,
      townStyle: 'tiled',
      season: '',
      size: 60,
      gridType: GridType.SQUARE,
      relief: 6,
      seed: 3,
    });
    expect(settleBattlefieldRequest({ makeup, size: 1, seed: 3 })).toMatchObject({ size: 20, relief: 2 });
  });

  it('puts aside a harbour with nowhere to be and the style of towns there are none of', () => {
    const { lake, port } = BATTLEFIELD_COMPOSITIONS;
    const settled = settleBattlefieldRequest({
      makeup: { ...lake, harbour: true },
      townStyle: 'sf',
      size: 40,
      seed: 3,
    });

    expect(settled).toMatchObject({ makeup: lake, townStyle: 'tiled' });
    expect(settleBattlefieldRequest({ makeup: port, townStyle: 'sf', size: 40, seed: 3 })).toMatchObject({
      makeup: port,
      townStyle: 'sf',
    });
  });
});

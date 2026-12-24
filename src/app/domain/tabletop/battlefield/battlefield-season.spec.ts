import { BATTLEFIELD_GROUND_IDS } from '@axe/domain/tabletop/battlefield/battlefield-ground';
import {
  battlefieldCrown,
  battlefieldGroves,
  battlefieldWash,
} from '@axe/domain/tabletop/battlefield/battlefield-season';

const ORDINARY = { single: 'grove_single', quad: 'grove_quad' };

describe('the look of a battlefield by season', () => {
  it('is as painted in summer and in no season in particular', () => {
    for (const season of ['', 'summer'] as const) {
      expect(BATTLEFIELD_GROUND_IDS.filter((ground) => battlefieldWash(ground, season))).toEqual([]);
      expect(battlefieldCrown(season)).toBe('forest');
    }
  });

  it('tells the other seasons apart by the colour of the plain and of the woods', () => {
    for (const ground of ['plain', 'forest'] as const) {
      const colors = (['spring', 'autumn', 'winter'] as const).map((season) => battlefieldWash(ground, season)?.color);
      expect(colors).not.toContain(undefined);
      expect(new Set(colors).size).toBe(3);
    }
  });

  it('leaves the picture below to be made out through it', () => {
    for (const season of ['spring', 'autumn', 'winter'] as const) {
      for (const ground of BATTLEFIELD_GROUND_IDS) {
        const { opacity = 0.5 } = battlefieldWash(ground, season) ?? {};
        expect(opacity).toBeGreaterThan(0);
        expect(opacity).toBeLessThan(1);
      }
    }
  });

  it('lays snow on everything but the water', () => {
    expect(BATTLEFIELD_GROUND_IDS.filter((ground) => !battlefieldWash(ground, 'winter'))).toEqual([
      'shallows',
      'river',
      'lake',
      'sea',
    ]);
  });
});

describe('battlefieldGroves', () => {
  it('are the season’s own where there are models of both, else the ordinary ones, else none', () => {
    const all = () => true;

    expect(battlefieldGroves('winter', all)).toEqual({ single: 'grove_singleWinter', quad: 'grove_quadWinter' });
    expect(battlefieldGroves('summer', all)).toEqual(ORDINARY);
    expect(battlefieldGroves('', all)).toEqual(ORDINARY);
    expect(battlefieldGroves('winter', (model) => model !== 'grove_quadWinter')).toEqual(ORDINARY);
    expect(battlefieldGroves('winter', (model) => model === 'grove_single')).toBeNull();
    expect(battlefieldGroves('', () => false)).toBeNull();
  });
});

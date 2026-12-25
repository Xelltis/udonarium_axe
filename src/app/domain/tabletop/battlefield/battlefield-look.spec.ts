import {
  BATTLEFIELD_CLIMATE_IDS,
  groundNameOf,
  groundRuleOf,
} from '@axe/domain/tabletop/battlefield/battlefield-climate';
import {
  BATTLEFIELD_GROUND_IDS,
  BATTLEFIELD_GROUNDS,
  type BattlefieldGroundId,
} from '@axe/domain/tabletop/battlefield/battlefield-ground';
import {
  battlefieldGroves,
  type BattlefieldLook,
  battlefieldLookOf,
} from '@axe/domain/tabletop/battlefield/battlefield-look';
import { FIELD_SEASONS } from '@axe/domain/tabletop/field/field-models';
import { GROUND_PAINT_FULL } from '@axe/domain/tabletop/ground/ground-chunk-data';

const WET: readonly BattlefieldGroundId[] = ['shallows', 'river', 'lake', 'sea'];
const washed = ({ washes }: BattlefieldLook) => BATTLEFIELD_GROUND_IDS.filter((ground) => washes[ground]);

describe('the look of a battlefield by season', () => {
  it('is as painted in summer and in no season in particular', () => {
    for (const season of ['', 'summer'] as const) {
      const look = battlefieldLookOf('green', season);
      expect(washed(look)).toEqual([]);
      expect(look).toMatchObject({ crown: 'forest', weather: { weatherKind: '' } });
    }
  });

  it('tells the other seasons apart by the colour of the plain and of the woods and by what falls', () => {
    const looks = (['spring', 'autumn', 'winter'] as const).map((season) => battlefieldLookOf('green', season));

    for (const ground of ['plain', 'forest'] as const) {
      const colors = looks.map(({ washes }) => washes[ground]?.color);
      expect(colors).not.toContain(undefined);
      expect(new Set(colors).size).toBe(3);
    }
    expect(looks.map(({ weather }) => weather.weatherKind)).toEqual(['petals', 'leaves', 'snow']);
  });

  it('lays snow on everything but the water in winter, and flowers in spring and summer alone', () => {
    const winter = battlefieldLookOf('green', 'winter');

    expect(BATTLEFIELD_GROUND_IDS.filter((ground) => !winter.washes[ground])).toEqual(WET);
    expect(FIELD_SEASONS.filter((season) => battlefieldLookOf('green', season).dressings.length > 0)).toEqual([
      '',
      'spring',
      'summer',
    ]);
  });
});

describe('the look of a battlefield by the land it lies in', () => {
  it('is another in every land, and the same in it whatever the season', () => {
    const others = BATTLEFIELD_CLIMATE_IDS.filter((climate) => climate !== 'green');

    for (const climate of others) {
      expect(battlefieldLookOf(climate, 'autumn')).toBe(battlefieldLookOf(climate, ''));
    }
    const pictures = others.map((climate) => battlefieldLookOf(climate, '').textures.plain);
    expect(new Set(pictures).size).toBe(others.length);
  });

  it('leaves the picture below to be made out through what lies over it', () => {
    for (const climate of BATTLEFIELD_CLIMATE_IDS) {
      for (const season of FIELD_SEASONS) {
        for (const { opacity } of Object.values(battlefieldLookOf(climate, season).washes)) {
          expect(opacity).toBeGreaterThan(0);
          expect(opacity).toBeLessThan(1);
        }
      }
    }
  });

  it('wears no more than ground may be painted with, and paints nothing that is built', () => {
    for (const climate of BATTLEFIELD_CLIMATE_IDS) {
      const { grounds, held, bare, bank, mottles } = battlefieldLookOf(climate, '').wear;
      const all = [...Object.values(grounds), held, bare, bank.wears, ...mottles.map(({ wears }) => wears)];
      for (const shares of all)
        expect(shares.reduce((sum, share) => sum + share, 0)).toBeLessThanOrEqual(GROUND_PAINT_FULL);
      for (const ground of ['street', 'plaza', 'court', 'house', 'rampart', 'bridge', 'pier'] as const) {
        expect(grounds[ground], `${climate} ${ground}`).toBeUndefined();
      }
    }
  });

  it('has something lie in every bed of water but the rim of a lake of lava, which has set hard', () => {
    for (const climate of BATTLEFIELD_CLIMATE_IDS) {
      const { fluids } = battlefieldLookOf(climate, '');
      expect(WET.filter((ground) => !fluids[ground])).toEqual(climate === 'volcano' ? ['shallows'] : []);
    }
    expect(battlefieldLookOf('snow', '').fluids.lake).toMatchObject({ water: { ice: 1 } });
    expect(battlefieldLookOf('volcano', '').fluids.river).toHaveProperty('lava');
  });
});

describe('what a land makes of its ground', () => {
  it('is as it is told of anywhere in green country', () => {
    for (const ground of BATTLEFIELD_GROUND_IDS) {
      expect(groundRuleOf(ground, 'green')).toEqual(BATTLEFIELD_GROUNDS[ground]);
      expect(groundNameOf(ground, 'green')).toBe(ground);
    }
  });

  it('is walked over at the same cost everywhere but on ice, which bears a piece over deep water', () => {
    const changed = BATTLEFIELD_CLIMATE_IDS.flatMap((climate) =>
      BATTLEFIELD_GROUND_IDS.filter((ground) => {
        const { extraCost, barred } = groundRuleOf(ground, climate);
        return extraCost !== BATTLEFIELD_GROUNDS[ground].extraCost || barred !== BATTLEFIELD_GROUNDS[ground].barred;
      }).map((ground) => `${climate} ${ground}`)
    );

    expect(changed).toEqual(['snow river', 'snow lake']);
    expect(groundRuleOf('river', 'snow').extraCost).toBe(1);
    expect(groundNameOf('river', 'snow')).toBe('frozenRiver');
  });
});

describe('battlefieldGroves', () => {
  it('are the season’s or the land’s own where there are models of both, else the ordinary ones, else none', () => {
    const ordinary = { single: 'grove_single', quad: 'grove_quad' };
    const all = () => true;
    const winter = battlefieldLookOf('green', 'winter');
    const green = battlefieldLookOf('green', '');

    expect(battlefieldGroves(winter, all)).toEqual({ single: 'grove_singleWinter', quad: 'grove_quadWinter' });
    expect(battlefieldGroves(battlefieldLookOf('desert', ''), all)).toEqual({
      single: 'grove_singleDesert',
      quad: 'grove_quadDesert',
    });
    expect(battlefieldGroves(green, all)).toEqual(ordinary);
    expect(battlefieldGroves(winter, (model) => model !== 'grove_quadWinter')).toEqual(ordinary);
    expect(battlefieldGroves(winter, (model) => model === 'grove_single')).toBeNull();
    expect(battlefieldGroves(green, () => false)).toBeNull();
  });
});

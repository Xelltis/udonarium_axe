import { GROUND_AMBIENCE_KINDS, SKY_AMBIENCE_KINDS } from '@axe/domain/effect/ambience/ambience-kind';
import { weatherLookOf } from '@axe/domain/tabletop/world/weather/weather-looks';
import { changesGround, staysWithoutMotion } from '@axe/domain/tabletop/world/weather/weather-parts';
import { MAX_WEATHER_FALL, weatherFallCount } from '@axe/domain/tabletop/world/weather-fall';

/** How wide the square is that takes in a board of thirty-two cells by twenty, where the camera sees all of it. */
const WHOLE_BOARD_PX = 2048;
/** The most meshes one kind of weather is put together from, each drawn in a call of its own. */
const MOST_MESHES = 8;

const looks = SKY_AMBIENCE_KINDS.map((kind) => ({ kind, look: weatherLookOf(kind)! }));

describe('what each kind of weather is put together from', () => {
  it('puts every kind offered together from something, and none that only lies on marked-off ground', () => {
    for (const { kind, look } of looks) expect(look?.parts.length, kind).toBeGreaterThan(0);
    const onlyGround = GROUND_AMBIENCE_KINDS.filter((kind) => !SKY_AMBIENCE_KINDS.includes(kind));
    for (const kind of onlyGround) expect(weatherLookOf(kind), kind).toBeNull();
  });

  it('tells every kind from every other by what it is made of', () => {
    const made = looks.map(({ look }) => JSON.stringify(look.parts));
    expect(new Set(made).size).toBe(looks.length);
  });

  it('stays within what the scene may draw over a whole board, laid at its thickest', () => {
    for (const { kind, look } of looks) {
      const meshes = look.parts.reduce((sum, part) => {
        if (part.part === 'mist') return sum + part.sheets;
        return sum + ({ splash: 2, fires: 3, curtains: 3 }[part.part as string] ?? 1);
      }, 0);
      expect(meshes, kind).toBeLessThanOrEqual(MOST_MESHES);
      for (const part of look.parts) {
        if (!('perMegapixel' in part)) continue;
        expect(weatherFallCount(part.perMegapixel, WHOLE_BOARD_PX), kind).toBeLessThanOrEqual(MAX_WEATHER_FALL);
      }
    }
  });

  it('strikes lightning in a storm alone', () => {
    const striking = looks.filter(({ look }) => look.parts.some((part) => part.part === 'bolts'));
    expect(striking.map(({ kind }) => kind)).toEqual(['storm']);
  });

  it('draws what goes slowly seldom, and what goes fast as often as the screen shows', () => {
    const slow = new Set(looks.filter(({ look }) => look.slow).map(({ kind }) => kind));
    for (const kind of ['fog', 'snow', 'clouds', 'aurora', 'butterflies', 'leaves'] as const) {
      expect(slow.has(kind), kind).toBe(true);
    }
    for (const kind of ['rain', 'storm', 'blizzard', 'sand', 'firerain'] as const) {
      expect(slow.has(kind), kind).toBe(false);
    }
  });

  it('draws nothing that only drifts, no faster than snow and hardly turning, as often as the screen shows', () => {
    const hurries = new Set(['bolts', 'gusts', 'meteors', 'fires', 'signs', 'splash', 'hail', 'shade']);
    const drifts = looks.filter(({ look }) =>
      look.parts.every((part) => {
        if (hurries.has(part.part)) return false;
        const pace = 'pace' in part && Array.isArray(part.pace) ? Math.hypot(...(part.pace as number[])) : 0;
        const blinks = 'blink' in part ? ((part.blink as { rate: number }).rate ?? 0) : 0;
        return pace <= 125 && blinks <= 3 && ('spin' in part ? Number(part.spin) <= 2 : true);
      })
    );

    expect(drifts.length).toBeGreaterThan(8);
    for (const { kind, look } of drifts) expect(look.slow, kind).toBe(true);
  });

  it('leaves the ground as snow covers it and the fog where it hangs with nothing moving, and no drops in the air', () => {
    const still = (kind: 'snow' | 'fog') =>
      weatherLookOf(kind)!
        .parts.filter(staysWithoutMotion)
        .map((part) => part.part);
    expect(still('snow')).toEqual(['cover', 'mist']);
    expect(new Set(still('fog'))).toEqual(new Set(['mist']));
  });

  it('changes the ground by what lies on it, and not by what is in the air', () => {
    expect(
      weatherLookOf('rain')!
        .parts.filter(changesGround)
        .map((part) => part.part)
    ).toEqual(['splash', 'wet']);
    expect(weatherLookOf('fog')!.parts.some(changesGround)).toBe(false);
  });
});

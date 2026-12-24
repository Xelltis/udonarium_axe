import {
  PICTURE_EFFECT_COLOURS,
  PICTURE_EFFECT_FAMILIES,
  PICTURE_EFFECT_KINDS,
  PICTURE_EFFECT_PRESETS,
  PICTURE_GLOW_WIDTH,
  PICTURE_OPACITY_FLOOR,
  type PictureEffect,
  pictureEffect,
  pictureEffectAt,
  pictureEffectCycleMs,
  pictureEffectFamilyOf,
  pictureEffectPeriodMs,
  pictureEffectPresetCode,
  pictureEffectPresetOf,
  pictureEffectRgb,
  type PictureEffectSample,
  pictureEffectsBeneath,
  pictureEffectsMove,
  pictureEffectTakesColour,
  pictureLookWith,
  pictureOpacity,
  type PictureRgb,
  readPictureEffects,
  shadePicture,
  UNCHANGED_PICTURE,
  withPictureEffect,
  writePictureEffects,
} from '@axe/domain/character/picture-effect';
import { BUFF_COLORS } from '@axe/domain/character/piece-colours';

const KINDS_OF = (family: string) => PICTURE_EFFECT_KINDS.filter((kind) => pictureEffectFamilyOf(kind) === family);
const at = (code: string, ms: number, look = {}) => pictureEffectAt(readPictureEffects(code), ms, look);
/** The values a field takes over one round of an effect, a millisecond apart. */
function over(code: string, field: (sample: PictureEffectSample) => number, look = {}): number[] {
  const effects = readPictureEffects(code);
  const period = pictureEffectCycleMs(effects);
  return Array.from({ length: period }, (_, ms) => field(pictureEffectAt(effects, ms, look)));
}
const range = (values: number[]) => [Math.min(...values), Math.max(...values)];
/** A number to so many places, with nought below zero read as nought. */
const rounded = (value: number, places = 3) => Math.round(value * 10 ** places) / 10 ** places + 0;
function expectSameColour(actual: PictureRgb, expected: PictureRgb): void {
  actual.forEach((channel, index) => expect(channel).toBeCloseTo(expected[index], 9));
}

/** The colour the page's filter functions make, by the matrices the filter effects standard gives them. */
function cssFiltered(filter: string, [r, g, b]: PictureRgb): PictureRgb {
  const clamp = (value: number) => Math.min(1, Math.max(0, value));
  const amount = Number(filter.match(/\(([\d.]+)\)/)![1]);
  const rest = 1 - amount;
  if (filter.startsWith('grayscale')) {
    return [
      clamp((0.2126 + 0.7874 * rest) * r + (0.7152 - 0.7152 * rest) * g + (0.0722 - 0.0722 * rest) * b),
      clamp((0.2126 - 0.2126 * rest) * r + (0.7152 + 0.2848 * rest) * g + (0.0722 - 0.0722 * rest) * b),
      clamp((0.2126 - 0.2126 * rest) * r + (0.7152 - 0.7152 * rest) * g + (0.0722 + 0.9278 * rest) * b),
    ];
  }
  if (filter.startsWith('sepia')) {
    return [
      clamp((0.393 + 0.607 * rest) * r + (0.769 - 0.769 * rest) * g + (0.189 - 0.189 * rest) * b),
      clamp((0.349 - 0.349 * rest) * r + (0.686 + 0.314 * rest) * g + (0.168 - 0.168 * rest) * b),
      clamp((0.272 - 0.272 * rest) * r + (0.534 - 0.534 * rest) * g + (0.131 + 0.869 * rest) * b),
    ];
  }
  if (filter.startsWith('brightness')) return [clamp(r * amount), clamp(g * amount), clamp(b * amount)];
  return [amount + r * (1 - 2 * amount), amount + g * (1 - 2 * amount), amount + b * (1 - 2 * amount)];
}

describe('the code of the effects on a picture', () => {
  it('reads one effect of each family and writes them back as they were', () => {
    const code = 'color:tint/green glow:yellow motion:pulse';

    expect(readPictureEffects(code)).toEqual([
      { kind: 'tint', colour: 'green' },
      { kind: 'glow', colour: 'yellow' },
      { kind: 'pulse', colour: '' },
    ]);
    expect(writePictureEffects(readPictureEffects(code))).toBe(code);
  });

  it('reads every kind it knows, and writes each family in its own order whatever order it was read in', () => {
    for (const kind of PICTURE_EFFECT_KINDS) {
      const effects = [pictureEffect(kind)];
      expect(readPictureEffects(writePictureEffects(effects)), kind).toEqual(effects);
    }
    expect(writePictureEffects(readPictureEffects('blink:blink motion:sway fade:ghost glow:red color:mono'))).toBe(
      'color:mono glow:red fade:ghost motion:sway blink:blink'
    );
  });

  it('keeps one effect of a family, the first, so a piece carries five at most', () => {
    const effects = readPictureEffects(
      'color:mono color:sepia glow:red glow:blue fade:ghost motion:hop motion:sway blink:shine blink:blink'
    );

    expect(effects.map((effect) => effect.kind)).toEqual(['mono', 'glow', 'ghost', 'hop', 'shine']);
    expect(effects).toHaveLength(PICTURE_EFFECT_FAMILIES.length);
  });

  it('passes over what it cannot read, and reads anything but text as no effect', () => {
    expect(readPictureEffects('aura:spin color:neon motion color:pulse tint mono glow:pink')).toEqual([
      { kind: 'glow', colour: 'pink' },
    ]);
    for (const code of ['', '   ', undefined, null, 3]) expect(readPictureEffects(code), String(code)).toEqual([]);
  });

  it('gives an effect that takes a colour its own where none is written, and one that takes none no colour', () => {
    expect(writePictureEffects(readPictureEffects('color:tint glow blink:flash/ motion:pulse/red'))).toBe(
      'color:tint/green glow:yellow motion:pulse blink:flash/red'
    );
    expect(readPictureEffects('color:silhouette blink:shine').map((effect) => effect.colour)).toEqual([
      'black',
      'white',
    ]);
  });

  it('reads a colour written in capitals, or as a hex, as the same colour in small letters', () => {
    expect(readPictureEffects('COLOR:TINT/#AA00FF Glow:Red')).toEqual([
      { kind: 'tint', colour: '#aa00ff' },
      { kind: 'glow', colour: 'red' },
    ]);
  });

  it('keeps the words of a family it does not know through an edit, and lets go of an unknown kind of one it knows', () => {
    const written = 'color:neon aura:spin/red motion:hop aura:other sparkle';

    expect(writePictureEffects(readPictureEffects('blink:blink'), written)).toBe('blink:blink aura:spin/red sparkle');
    expect(writePictureEffects([], written)).toBe('aura:spin/red sparkle');
    expect(writePictureEffects([], undefined)).toBe('');
  });

  it('puts an effect in place of the one of its family, and beside those of the others', () => {
    const effects = readPictureEffects('color:mono motion:sway');

    expect(writePictureEffects(withPictureEffect(effects, pictureEffect('sepia')))).toBe('color:sepia motion:sway');
    expect(writePictureEffects(withPictureEffect(effects, pictureEffect('flash', 'blue')))).toBe(
      'color:mono motion:sway blink:flash/blue'
    );
  });

  it('says which kinds take a colour', () => {
    expect(PICTURE_EFFECT_KINDS.filter(pictureEffectTakesColour)).toEqual([
      'tint',
      'silhouette',
      'glow',
      'flash',
      'shine',
    ]);
  });

  it('names the five families with the kinds of each', () => {
    expect(PICTURE_EFFECT_FAMILIES.map((family) => [family, KINDS_OF(family)])).toEqual([
      ['color', ['tint', 'mono', 'sepia', 'silhouette', 'dark', 'invert']],
      ['glow', ['glow']],
      ['fade', ['ghost']],
      ['motion', ['tremble', 'sway', 'float', 'pulse', 'wobble', 'hop']],
      ['blink', ['blink', 'flash', 'shine']],
    ]);
  });
});

describe('the states a piece can be shown in by name', () => {
  it('are the eighteen agreed on, each the effects it was agreed to lay on the picture', () => {
    expect(PICTURE_EFFECT_PRESETS.map((preset) => [preset.id, preset.code])).toEqual([
      ['poison', 'blink:flash/green'],
      ['bleeding', 'blink:flash/red'],
      ['burning', 'color:tint/orange glow:orange motion:tremble'],
      ['paralysis', 'color:tint/yellow motion:tremble'],
      ['sleep', 'color:dark motion:sway'],
      ['petrified', 'color:mono'],
      ['confusion', 'color:tint/purple motion:sway'],
      ['charm', 'glow:pink motion:pulse'],
      ['fear', 'color:dark motion:tremble'],
      ['blind', 'color:dark'],
      ['silence', 'color:tint/gray'],
      ['slow', 'color:tint/blue'],
      ['dying', 'motion:wobble blink:flash/red'],
      ['invisible', 'glow:white fade:ghost'],
      ['excited', 'glow:red motion:pulse'],
      ['floating', 'motion:float'],
      ['unidentified', 'color:silhouette/black'],
      ['blessed', 'glow:yellow'],
    ]);
  });

  it('are each written as their effects write them, and no two alike', () => {
    for (const preset of PICTURE_EFFECT_PRESETS) {
      expect(writePictureEffects(readPictureEffects(preset.code)), preset.id).toBe(preset.code);
    }
    expect(new Set(PICTURE_EFFECT_PRESETS.map((preset) => preset.code)).size).toBe(PICTURE_EFFECT_PRESETS.length);
  });

  it('are told from the code of a piece showing exactly one of them, whatever else of a later version it carries', () => {
    expect(pictureEffectPresetOf('motion:tremble color:tint/orange glow:orange')).toBe('burning');
    expect(pictureEffectPresetOf('color:dark aura:spin')).toBe('blind');
    expect(pictureEffectPresetOf('color:dark motion:hop')).toBeNull();
    expect(pictureEffectPresetOf('')).toBeNull();
    expect(pictureEffectPresetOf('aura:spin')).toBeNull();
  });
});

describe('the colour of an effect', () => {
  it('is named from a buff’s eight colours, white and black', () => {
    expect([...PICTURE_EFFECT_COLOURS]).toEqual([...BUFF_COLORS.map((colour) => colour.id), 'white', 'black']);
  });

  it('is read by name or as a hex, and falls back on its kind’s own where it cannot be read', () => {
    const green = BUFF_COLORS.find((colour) => colour.id === 'green')!.hex;
    const rgbOfHex = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255);

    expect(pictureEffectRgb(pictureEffect('tint', 'green'))).toEqual(rgbOfHex(green));
    expect(pictureEffectRgb(pictureEffect('tint', 'white'))).toEqual([1, 1, 1]);
    expect(pictureEffectRgb(pictureEffect('silhouette'))).toEqual([0, 0, 0]);
    expect(pictureEffectRgb(pictureEffect('glow', '#ff8000'))).toEqual([1, 128 / 255, 0]);
    expect(pictureEffectRgb(pictureEffect('tint', 'chartreuse'))).toEqual(rgbOfHex(green));
  });
});

describe('what the effects do to a picture at a moment', () => {
  it('leaves a picture with no effect as it is', () => {
    expect(pictureEffectAt([], 1234)).toBe(UNCHANGED_PICTURE);
    expect(shadePicture(UNCHANGED_PICTURE, [0.2, 0.4, 0.6])).toEqual([0.2, 0.4, 0.6]);
    expect(pictureOpacity(UNCHANGED_PICTURE, 0.15)).toBe(0.15);
  });

  it('changes the colour as the page’s filter of the same name does', () => {
    const colours: PictureRgb[] = [
      [1, 1, 1],
      [0, 0, 0],
      [0.8, 0.2, 0.1],
      [0.1, 0.6, 0.9],
      [0.5, 0.5, 0.5],
    ];
    const filters = { mono: 'grayscale(1)', sepia: 'sepia(0.9)', dark: 'brightness(0.45)', invert: 'invert(1)' };

    for (const [kind, filter] of Object.entries(filters)) {
      const sample = at(`color:${kind}`, 0);
      expect(sample.filter, kind).toBe(filter);
      expect(sample.mix, kind).toBe(0);
      for (const colour of colours) {
        const shaded = shadePicture(sample, colour);
        cssFiltered(filter, colour).forEach((channel, index) => expect(shaded[index], kind).toBeCloseTo(channel, 6));
      }
    }
  });

  it('mixes a picture 45% towards the colour laid over it, and wholly into a silhouette’s', () => {
    const tint = at('color:tint/blue', 0);
    const blue = pictureEffectRgb(pictureEffect('tint', 'blue'));

    expect(tint.mix).toBeCloseTo(0.45, 9);
    expectSameColour(tint.mixRgb, blue);
    expectSameColour(shadePicture(tint, [1, 1, 1]), [
      0.55 + 0.45 * blue[0],
      0.55 + 0.45 * blue[1],
      0.55 + 0.45 * blue[2],
    ]);
    expect(shadePicture(at('color:silhouette/black', 0), [0.9, 0.7, 0.3])).toEqual([0, 0, 0]);
    expect(at('color:silhouette/black', 0).opacity).toBe(1);
  });

  it('glows 6% of the shorter side out from the edge, in its colour', () => {
    const sample = at('glow:pink', 0);

    expect([sample.glow, sample.glowWidth, PICTURE_GLOW_WIDTH]).toEqual([1, 0.06, 0.06]);
    expect(sample.glowRgb).toEqual(pictureEffectRgb(pictureEffect('glow', 'pink')));
    expect(at('color:mono', 0).glowWidth).toBe(0);
  });

  it('fades a picture to 0.45, never below 0.2 with what else thins it, and never more solid than without it', () => {
    const ghost = at('fade:ghost', 0);

    expect(ghost.opacity).toBe(0.45);
    expect(pictureOpacity(ghost)).toBe(0.45);
    expect(pictureOpacity(ghost, 0.5)).toBeCloseTo(0.225, 9);
    expect(pictureOpacity(at('fade:ghost blink:blink', 400), 0.5)).toBe(PICTURE_OPACITY_FLOOR);
    expect(pictureOpacity(ghost, 0.15)).toBe(0.15);
  });

  it('moves a trembling picture a fortieth of its width and a hundredth of its height, round each second', () => {
    const across = range(over('motion:tremble', (sample) => sample.dx));
    const up = range(over('motion:tremble', (sample) => sample.dy));

    expect(across[0]).toBeGreaterThanOrEqual(-0.025);
    expect(across[1]).toBeLessThanOrEqual(0.025);
    expect(across[1]).toBeGreaterThan(0.02);
    expect(up[0]).toBeGreaterThanOrEqual(-0.01);
    expect(up[1]).toBeGreaterThan(0.008);
    expect(at('motion:tremble', 1000)).toEqual(at('motion:tremble', 0));
    expect(pictureEffectPeriodMs('tremble')).toBe(1000);
  });

  it('sways a picture 7° either way about its foot in two seconds', () => {
    expect(range(over('motion:sway', (sample) => sample.turn)).map((turn) => rounded(turn))).toEqual([-7, 7]);
    expect(pictureEffectPeriodMs('sway')).toBe(2000);
  });

  it('floats a standing picture between 3% and 9% of its height, and swells a lying one instead of sliding it', () => {
    expect(range(over('motion:float', (sample) => sample.dy)).map((dy) => rounded(dy))).toEqual([0.03, 0.09]);
    const lying = over('motion:float', (sample) => sample.scale, { lying: true });
    expect(range(lying).map((scale) => rounded(scale))).toEqual([1.05, 1.12]);
    expect(over('motion:float', (sample) => sample.dy, { lying: true }).every((dy) => dy === 0)).toBe(true);
    expect(pictureEffectPeriodMs('float')).toBe(2400);
  });

  it('pulses a picture to 1.07, back, to 1.04 and back in each second', () => {
    expect([0, 140, 280, 420, 560, 800].map((ms) => rounded(at('motion:pulse', ms).scale))).toEqual([
      1, 1.07, 1, 1.04, 1, 1,
    ]);
    expect(range(over('motion:pulse', (sample) => sample.scale)).map((scale) => rounded(scale))).toEqual([1, 1.07]);
  });

  it('wobbles a picture between -10° and 4°, sinking it 2% where standing, in 2.6 seconds', () => {
    const turns = range(over('motion:wobble', (sample) => sample.turn)).map((turn) => rounded(turn));
    const sinks = range(over('motion:wobble', (sample) => sample.dy)).map((dy) => rounded(dy));

    expect(turns).toEqual([-10, 4]);
    expect(sinks).toEqual([-0.02, 0]);
    expect(over('motion:wobble', (sample) => sample.dy, { lying: true }).every((dy) => dy === 0)).toBe(true);
    expect(pictureEffectPeriodMs('wobble')).toBe(2600);
  });

  it('hops a standing picture up to 6% of its height in 0.7 seconds, and swells a lying one as far', () => {
    expect(range(over('motion:hop', (sample) => sample.dy)).map((dy) => rounded(dy))).toEqual([0, 0.06]);
    expect(range(over('motion:hop', (sample) => sample.scale, { lying: true })).map((s) => rounded(s))).toEqual([
      1, 1.06,
    ]);
    expect(pictureEffectPeriodMs('hop')).toBe(700);
  });

  it('blinks between whole and 0.3 opaque in 0.8 seconds, smoothly', () => {
    const opacities = over('blink:blink', (sample) => sample.opacity);

    expect(range(opacities).map((opacity) => rounded(opacity))).toEqual([0.3, 1]);
    expect(Math.max(...opacities.slice(1).map((opacity, ms) => Math.abs(opacity - opacities[ms])))).toBeLessThan(0.01);
  });

  it('flashes its colour in and out, to 65%, each second', () => {
    expect(range(over('blink:flash/green', (sample) => sample.mix)).map((mix) => rounded(mix))).toEqual([0, 0.65]);
    expectSameColour(at('blink:flash/green', 500).mixRgb, pictureEffectRgb(pictureEffect('flash', 'green')));
  });

  it('lays a flash over a colour as the one and then the other', () => {
    const tint = at('color:tint/blue', 0);
    const flash = at('blink:flash/red', 300);
    const both = at('color:tint/blue blink:flash/red', 300);

    expectSameColour(shadePicture(both, [0.3, 0.6, 0.9]), shadePicture(flash, shadePicture(tint, [0.3, 0.6, 0.9])));
  });

  it('shines a glowing edge between 0.3 and full in 1.4 seconds, in its own colour, or in white where nothing glows', () => {
    expect(range(over('blink:shine', (sample) => sample.glow)).map((glow) => rounded(glow))).toEqual([0.3, 1]);
    expect(at('blink:shine', 0).glowRgb).toEqual([1, 1, 1]);
    expect(at('glow:red blink:shine', 0).glowRgb).toEqual(pictureEffectRgb(pictureEffect('glow', 'red')));
    expect(at('blink:shine', 0).glowWidth).toBe(PICTURE_GLOW_WIDTH);
  });

  it('holds each effect still where nothing may move, keeping what it says', () => {
    const still = (code: string, look = {}) => pictureEffectAt(readPictureEffects(code), 777, { still: true, ...look });

    for (const kind of KINDS_OF('motion').filter((kind) => !['float', 'wobble'].includes(kind))) {
      const sample = still(`motion:${kind}`);
      expect([sample.dx, sample.dy, sample.scale, sample.turn], kind).toEqual([0, 0, 1, 0]);
    }
    expect(still('motion:float').dy).toBeCloseTo(0.06, 9);
    expect(still('motion:float', { lying: true }).scale).toBeCloseTo(1.085, 9);
    expect(still('motion:wobble').turn).toBeCloseTo(-6, 9);
    expect(still('blink:blink').opacity).toBeCloseTo(0.65, 9);
    expect(still('blink:flash').mix).toBeCloseTo(0.4, 9);
    expect(still('blink:shine').glow).toBeCloseTo(0.8, 9);
  });

  it('keeps nothing changing over time where nothing may move', () => {
    const everything = 'color:tint glow fade:ghost motion:wobble blink:flash';
    const samples = [0, 123, 456, 999].map((ms) =>
      pictureEffectAt(readPictureEffects(everything), ms, { still: true })
    );

    expect(new Set(samples.map((sample) => JSON.stringify(sample))).size).toBe(1);
  });

  it('says which effects keep a picture being drawn: the motions and the blinks', () => {
    const moving = KINDS_OF('motion').concat(KINDS_OF('blink'));

    for (const kind of PICTURE_EFFECT_KINDS) {
      expect(pictureEffectsMove([pictureEffect(kind)]), kind).toBe(moving.includes(kind));
    }
    expect(pictureEffectsMove([])).toBe(false);
  });

  it('comes round again all together once every moving effect has', () => {
    expect(pictureEffectCycleMs(readPictureEffects('color:mono glow'))).toBe(0);
    expect(pictureEffectCycleMs(readPictureEffects('motion:hop'))).toBe(700);
    expect(pictureEffectCycleMs(readPictureEffects('motion:hop blink:blink'))).toBe(5600);
    expect(pictureEffectCycleMs(readPictureEffects('motion:wobble blink:shine'))).toBe(18200);
  });

  it('is the same on every screen at the same moment, before nought and after, and at a moment it cannot read', () => {
    const code = 'color:tint glow:red motion:float blink:flash';

    expect(at(code, 1500)).toEqual(at(code, 1500));
    expect(at(code, -600)).toEqual(at(code, 11400));
    expect(at(code, 1200 + 12000 * 1000)).toEqual(at(code, 1200));
    expect(at(code, Number.NaN)).toEqual(at(code, 0));
  });
});

/** Each channel of a colour as written made linear, looked up by the channel in 4096ths. */
const LINEAR = Array.from({ length: 4097 }, (_, step) => {
  const channel = step / 4096;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
});

/** The relative luminance of a colour as written laid over a ground, as the accessibility guidelines measure it. */
function luminanceOver(ground: PictureRgb, colour: PictureRgb, opacity: number): number {
  const linear = (index: number) =>
    LINEAR[Math.round(Math.min(1, Math.max(0, ground[index] + (colour[index] - ground[index]) * opacity)) * 4096)];
  return 0.2126 * linear(0) + 0.7152 * linear(1) + 0.0722 * linear(2);
}

const PICTURE_COLOURS: PictureRgb[] = [
  [1, 1, 1],
  [0.5, 0.5, 0.5],
  [0, 0, 0],
  [1, 0, 0],
];
const GROUNDS: PictureRgb[] = [
  [0, 0, 0],
  [1, 1, 1],
];

/** How bright each thing a picture under a sample is drawn as looks: its colours on dark and light ground, and its glow. */
function brightnesses(sample: PictureEffectSample): number[] {
  const opacity = pictureOpacity(sample);
  const shaded = PICTURE_COLOURS.map((colour) => shadePicture(sample, colour));
  const values: number[] = [];
  for (const ground of GROUNDS) {
    for (const colour of shaded) values.push(luminanceOver(ground, colour, opacity));
    values.push(luminanceOver(ground, sample.glowRgb, sample.glow * opacity));
  }
  return values;
}

/**
 * The most times a brightness goes up and down again by a tenth or more within any one second, a
 * change counted once it has come a tenth from the last turn the other way.
 */
function roundTripsPerSecond(brightness: (ms: number) => number[], spanMs: number): number {
  const times: number[][] = [];
  const lows: number[] = [];
  const highs: number[] = [];
  const ways: number[] = [];
  for (let ms = 0; ms <= spanMs; ms++) {
    const values = brightness(ms);
    for (let index = 0; index < values.length; index++) {
      const value = values[index];
      if (ms === 0) {
        times[index] = [];
        lows[index] = highs[index] = value;
        ways[index] = 0;
      }
      if (ways[index] >= 0 && value > highs[index]) highs[index] = value;
      if (ways[index] <= 0 && value < lows[index]) lows[index] = value;
      if (ways[index] >= 0 && highs[index] - value >= 0.1) {
        times[index].push(ms);
        ways[index] = -1;
        lows[index] = value;
      } else if (ways[index] <= 0 && value - lows[index] >= 0.1) {
        times[index].push(ms);
        ways[index] = 1;
        highs[index] = value;
      }
    }
  }
  let most = 0;
  for (const turns of times) {
    let first = 0;
    for (let last = 0; last < turns.length; last++) {
      while (turns[last] - turns[first] >= 1000) first++;
      most = Math.max(most, last - first + 1);
    }
  }
  return most / 2;
}

/** Whether two samples draw the picture as bright, in every field that says how bright, which no motion may touch. */
function shadedAlike(a: PictureEffectSample, b: PictureEffectSample): boolean {
  return (
    a.matrix === b.matrix &&
    a.filter === b.filter &&
    a.mix === b.mix &&
    a.mixRgb.every((channel, index) => channel === b.mixRgb[index]) &&
    a.opacity === b.opacity &&
    a.glow === b.glow &&
    a.glowRgb.every((channel, index) => channel === b.glowRgb[index]) &&
    a.glowWidth === b.glowWidth
  );
}

describe('how fast a picture flashes', () => {
  /** Long enough to see every second of the blink's round from the first change it makes. */
  const spanOf = (effects: PictureEffect[]) => 2 * pictureEffectCycleMs(effects) + 1000;
  const flashing = (effects: PictureEffect[]) =>
    roundTripsPerSecond((ms) => brightnesses(pictureEffectAt(effects, ms)), spanOf(effects));
  const choices = (family: string, colours: readonly string[] = []): PictureEffect[][] => [
    [],
    ...KINDS_OF(family).flatMap((kind) =>
      pictureEffectTakesColour(kind) && colours.length > 0
        ? colours.map((colour) => [pictureEffect(kind, colour)])
        : [[pictureEffect(kind)]]
    ),
  ];

  it('is counted by a check that sees three flashes a second where there are three', () => {
    const fast = (ms: number) => [0.5 + 0.4 * Math.cos((2 * Math.PI * 3 * ms) / 1000)];

    expect(roundTripsPerSecond(fast, 3000)).toBe(3);
    expect(roundTripsPerSecond(() => [0.5], 3000)).toBe(0);
  });

  it('is no faster than the blinks themselves, which the check sees', () => {
    expect(flashing(readPictureEffects('blink:blink'))).toBe(1.5);
    expect(flashing(readPictureEffects('blink:flash/red'))).toBe(1);
    expect(flashing(readPictureEffects('blink:shine/red'))).toBe(1);
  });

  it.each(
    choices('blink', ['red', '#ff0000', 'white', 'black']).map(
      (blink) => [writePictureEffects(blink) || 'none', blink] as const
    )
  )(
    'never goes up and down by a tenth of its brightness more than twice a second, nor in colour more than once, whatever effects come together with the blink %s',
    (_name, blink) => {
      const limit = blink.length > 0 && pictureEffectTakesColour(blink[0].kind) ? 1 : 2;
      const tooFast: string[] = [];
      for (const colour of choices('color')) {
        for (const glow of choices('glow')) {
          for (const fade of choices('fade')) {
            const effects = [...colour, ...glow, ...fade, ...blink];
            const rate = flashing(effects);
            if (rate > limit) tooFast.push(`${writePictureEffects(effects)}: ${rate}`);
          }
        }
      }

      expect(tooFast).toEqual([]);
    }
  );

  it('is never changed by a motion, which leaves every colour and opacity as it was', () => {
    const differs: string[] = [];
    for (const motion of KINDS_OF('motion')) {
      for (const blink of ['', 'blink:blink', 'blink:flash', 'blink:shine']) {
        const without = readPictureEffects(`color:tint glow fade:ghost ${blink}`);
        const withIt = withPictureEffect(without, pictureEffect(motion));
        for (let ms = 0; ms < 3000; ms++) {
          if (!shadedAlike(pictureEffectAt(without, ms), pictureEffectAt(withIt, ms))) {
            differs.push(`${motion} ${blink} at ${ms}`);
            break;
          }
        }
      }
    }

    expect(differs).toEqual([]);
  });
});

describe('pictureEffectPresetCode()', () => {
  it('gives the code of each state the picture effects name, as the list writes it', () => {
    for (const preset of PICTURE_EFFECT_PRESETS)
      expect(pictureEffectPresetCode(preset.id), preset.id).toBe(preset.code);
  });
});

describe('pictureLookWith()', () => {
  const BURNING = 'color:tint/orange glow:orange motion:tremble';

  it('shows a family laid by hand over the looks beneath it, and the first look of a family none above has', () => {
    expect(pictureLookWith('color:mono', [BURNING, 'motion:sway blink:flash/green'])).toBe(
      'color:mono glow:orange motion:tremble blink:flash/green'
    );
  });

  it('takes the first look of a family over the later ones', () => {
    expect(pictureLookWith('', ['motion:sway', 'motion:tremble color:dark'])).toBe('color:dark motion:sway');
  });

  it('gives back the code laid by hand as it is written where nothing beneath shows through', () => {
    expect(pictureLookWith(` ${BURNING} aura:spin `, [])).toBe(`${BURNING} aura:spin`);
    expect(pictureLookWith(`${BURNING} aura:spin`, ['color:mono', 'motion:sway'])).toBe(`${BURNING} aura:spin`);
    expect(pictureLookWith('', ['', 'aura:spin color:rainbow'])).toBe('');
  });

  it('keeps the words of a family a later version knows once a look shows through', () => {
    expect(pictureLookWith('aura:spin color:mono', ['motion:sway'])).toBe('color:mono motion:sway aura:spin');
  });
});

describe('pictureEffectsBeneath()', () => {
  const told = (own: string, beneath: readonly string[]) =>
    pictureEffectsBeneath(own, beneath).map(({ effect, from }) => [writePictureEffects([effect]), from]);

  it('gives each family the code has none of the first look’s effect of it, with where that look stands', () => {
    expect(told('color:mono', ['color:tint/orange glow:orange', 'motion:sway glow:white', 'motion:tremble'])).toEqual([
      ['glow:orange', 0],
      ['motion:sway', 1],
    ]);
  });

  it('gives none where the code covers every family a look has, or nothing lies beneath', () => {
    expect(told('color:mono motion:sway', ['color:dark', 'motion:tremble'])).toEqual([]);
    expect(told('color:mono', [])).toEqual([]);
    expect(told('', ['', 'aura:spin'])).toEqual([]);
  });

  it('is what the picture shows of the looks beneath, family by family', () => {
    const own = 'color:mono';
    const beneath = ['color:tint/orange glow:orange motion:tremble', 'motion:sway blink:flash/green'];
    expect(
      writePictureEffects([...readPictureEffects(own), ...pictureEffectsBeneath(own, beneath).map((one) => one.effect)])
    ).toBe(pictureLookWith(own, beneath));
  });
});

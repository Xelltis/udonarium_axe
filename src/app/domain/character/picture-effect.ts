import { clamp01 } from '@axe/core/util/clamp';
import { hexChannels } from '@axe/core/util/hex-color';
import { resolveBuffColor } from '@axe/domain/character/piece-colours';

/**
 * The effects kept on a piece's picture: a colour laid over it, an edge that glows, a fade, a
 * motion and a blink.
 *
 * Each effect belongs to one of five families, and a piece carries one effect of a family at most,
 * so five in all. A piece keeps them as a code of words parted by spaces, family by family:
 * `family:kind`, with the colour after a slash where the effect takes one (`color:tint/green`). The
 * edge has one kind only and is named by its family, its colour after the colon (`glow:yellow`).
 *
 * What an effect does is a function of the clock and nothing else, counted from nought on every
 * screen alike, so the table, the page and the video, asking at the same moment, draw the same
 * look: the table writes a sample into the picture's material each frame, the page turns samples
 * into keyframes, and the video paints a sample onto its canvas. Every colour is worked on as it is
 * written, each channel from 0 to 1 before it is made linear, the way the page's filters work.
 */

/** The families an effect belongs to, in the order they are written and laid on the picture. */
export const PICTURE_EFFECT_FAMILIES = ['color', 'glow', 'fade', 'motion', 'blink'] as const;
export type PictureEffectFamily = (typeof PICTURE_EFFECT_FAMILIES)[number];

/** Every effect, by the word its code names it by, family by family. */
export const PICTURE_EFFECT_KINDS = [
  'tint',
  'mono',
  'sepia',
  'silhouette',
  'dark',
  'invert',
  'glow',
  'ghost',
  'tremble',
  'sway',
  'float',
  'pulse',
  'wobble',
  'hop',
  'blink',
  'flash',
  'shine',
] as const;
export type PictureEffectKind = (typeof PICTURE_EFFECT_KINDS)[number];

/** The colours an effect may be given by name: a buff's eight, then white and black. `#rrggbb` is taken besides. */
export const PICTURE_EFFECT_COLOURS = [
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
  'gray',
  'white',
  'black',
] as const;

/** An effect kept on a piece's picture. */
export interface PictureEffect {
  readonly kind: PictureEffectKind;
  /** The colour as the code writes it, by name or as `#rrggbb`; empty for an effect that takes none. */
  readonly colour: string;
}

/** A colour as it is written, red, green and blue each from 0 to 1. */
export type PictureRgb = readonly [number, number, number];

/** What the effects on a picture do to it at a moment. */
export interface PictureEffectSample {
  /**
   * The change of colour, as three rows of red, green and blue, each the weights of red, green and
   * blue and then a constant: twelve numbers. Each channel is held between 0 and 1 afterwards.
   */
  readonly matrix: readonly number[];
  /** The same change written as the page's filter function, as `grayscale(1)`; empty for none. */
  readonly filter: string;
  /** The colour the picture is mixed towards once its colour is changed, and how far, from 0 to 1. */
  readonly mixRgb: PictureRgb;
  readonly mix: number;
  /** What the picture's opacity, and its glowing edge's, is multiplied by. */
  readonly opacity: number;
  /** How far the picture is moved, as parts of its width to the right and of its height upwards. */
  readonly dx: number;
  readonly dy: number;
  /** How many times its size the picture is drawn. */
  readonly scale: number;
  /** How far the picture is turned, in degrees clockwise as it is looked at. */
  readonly turn: number;
  /** How strongly the edge glows, from 0 for not at all to 1, and in what colour. */
  readonly glow: number;
  readonly glowRgb: PictureRgb;
  /** How far out from the picture's outline the glow reaches, as a part of its shorter side; 0 where it does not glow. */
  readonly glowWidth: number;
}

/** How the picture the effects are drawn on stands. */
export interface PictureLook {
  /**
   * Whether the picture lies flat on what it stands on, as a piece seen from straight above, on a
   * wall or on a board does. A standing picture turns and grows about its foot; a lying one about
   * its middle, and what would lift it off the ground swells it instead.
   */
  readonly lying?: boolean;
  /** Whether nothing may move, as where motion is asked to stop: each effect holds its still look. */
  readonly still?: boolean;
}

/** How far out the edge glows, as a part of the picture's shorter side. */
export const PICTURE_GLOW_WIDTH = 0.06;

/** The thinnest a fade or a blink leaves a picture, together with what else thins it, as stealth. */
export const PICTURE_OPACITY_FLOOR = 0.2;

interface KindRule {
  readonly family: PictureEffectFamily;
  /** The colour the effect is drawn in where its code names none, or one not read; empty for an effect that takes none. */
  readonly colour: string;
  /** How long the effect takes to come round again, in milliseconds; nought for one that holds still. */
  readonly periodMs: number;
}

const RULES: Readonly<Record<PictureEffectKind, KindRule>> = {
  tint: { family: 'color', colour: 'green', periodMs: 0 },
  mono: { family: 'color', colour: '', periodMs: 0 },
  sepia: { family: 'color', colour: '', periodMs: 0 },
  silhouette: { family: 'color', colour: 'black', periodMs: 0 },
  dark: { family: 'color', colour: '', periodMs: 0 },
  invert: { family: 'color', colour: '', periodMs: 0 },
  glow: { family: 'glow', colour: 'yellow', periodMs: 0 },
  ghost: { family: 'fade', colour: '', periodMs: 0 },
  tremble: { family: 'motion', colour: '', periodMs: 1000 },
  sway: { family: 'motion', colour: '', periodMs: 2000 },
  float: { family: 'motion', colour: '', periodMs: 2400 },
  pulse: { family: 'motion', colour: '', periodMs: 1000 },
  wobble: { family: 'motion', colour: '', periodMs: 2600 },
  hop: { family: 'motion', colour: '', periodMs: 700 },
  blink: { family: 'blink', colour: '', periodMs: 800 },
  flash: { family: 'blink', colour: 'red', periodMs: 1000 },
  shine: { family: 'blink', colour: 'white', periodMs: 1400 },
};

/** The states a piece can be shown in by name, each the code of the effects it lays on the picture. */
export const PICTURE_EFFECT_PRESETS = [
  { id: 'poison', code: 'blink:flash/green' },
  { id: 'bleeding', code: 'blink:flash/red' },
  { id: 'burning', code: 'color:tint/orange glow:orange motion:tremble' },
  { id: 'paralysis', code: 'color:tint/yellow motion:tremble' },
  { id: 'sleep', code: 'color:dark motion:sway' },
  { id: 'petrified', code: 'color:mono' },
  { id: 'confusion', code: 'color:tint/purple motion:sway' },
  { id: 'charm', code: 'glow:pink motion:pulse' },
  { id: 'fear', code: 'color:dark motion:tremble' },
  { id: 'blind', code: 'color:dark' },
  { id: 'silence', code: 'color:tint/gray' },
  { id: 'slow', code: 'color:tint/blue' },
  { id: 'dying', code: 'motion:wobble blink:flash/red' },
  { id: 'invisible', code: 'glow:white fade:ghost' },
  { id: 'excited', code: 'glow:red motion:pulse' },
  { id: 'floating', code: 'motion:float' },
  { id: 'unidentified', code: 'color:silhouette/black' },
  { id: 'blessed', code: 'glow:yellow' },
] as const satisfies readonly { id: string; code: string }[];
export type PictureEffectPresetId = (typeof PICTURE_EFFECT_PRESETS)[number]['id'];

const IDENTITY: readonly number[] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const BLACK: PictureRgb = [0, 0, 0];
/** The colours read from their words, which the effects ask for every frame; let go of all at once past a few dozen. */
const RGB_OF_WORD = new Map<string, PictureRgb | null>();
const MOST_WORDS_KEPT = 64;
const NAMED_HEX: Readonly<Record<string, string>> = {
  white: '#ffffff',
  白: '#ffffff',
  black: '#000000',
  黒: '#000000',
};

/** The changes of colour that are a matrix, each with the filter function the page writes for it. */
const MATRICES: Readonly<Partial<Record<PictureEffectKind, { matrix: readonly number[]; filter: string }>>> = {
  mono: {
    matrix: [0.2126, 0.7152, 0.0722, 0, 0.2126, 0.7152, 0.0722, 0, 0.2126, 0.7152, 0.0722, 0],
    filter: 'grayscale(1)',
  },
  sepia: {
    matrix: [0.4537, 0.6921, 0.1701, 0, 0.3141, 0.7174, 0.1512, 0, 0.2448, 0.4806, 0.2179, 0],
    filter: 'sepia(0.9)',
  },
  dark: { matrix: [0.45, 0, 0, 0, 0, 0.45, 0, 0, 0, 0, 0.45, 0], filter: 'brightness(0.45)' },
  invert: { matrix: [-1, 0, 0, 1, 0, -1, 0, 1, 0, 0, -1, 1], filter: 'invert(1)' },
};

/** How far a colour of its own is mixed in by the colour family's effects that lay one on. */
const COLOUR_MIX: Readonly<Partial<Record<PictureEffectKind, number>>> = { tint: 0.45, silhouette: 1 };

/** How large a pulse draws the picture through its beat, as the part of the beat each size is reached at. */
const PULSE_KEYS: readonly (readonly [number, number])[] = [
  [0, 1],
  [0.14, 1.07],
  [0.28, 1],
  [0.42, 1.04],
  [0.56, 1],
  [1, 1],
];

/** What no effect does to a picture: nothing. */
export const UNCHANGED_PICTURE: PictureEffectSample = {
  matrix: IDENTITY,
  filter: '',
  mixRgb: BLACK,
  mix: 0,
  opacity: 1,
  dx: 0,
  dy: 0,
  scale: 1,
  turn: 0,
  glow: 0,
  glowRgb: BLACK,
  glowWidth: 0,
};

/** The family an effect belongs to. */
export function pictureEffectFamilyOf(kind: PictureEffectKind): PictureEffectFamily {
  return RULES[kind].family;
}

/** Whether an effect is drawn in a colour that may be chosen. */
export function pictureEffectTakesColour(kind: PictureEffectKind): boolean {
  return RULES[kind].colour !== '';
}

/** An effect, in the colour given where it takes one, and in its kind's own where none is given. */
export function pictureEffect(kind: PictureEffectKind, colour = ''): PictureEffect {
  const own = RULES[kind].colour;
  return { kind, colour: own ? colour.trim().toLowerCase() || own : '' };
}

/**
 * The word that says a family has no effect, after the family and a colon: `motion:none`. Every
 * family is read so, the edge too, whose colour would otherwise stand there, so that a code names
 * a family's having none alike wherever it is read.
 */
export const PICTURE_EFFECT_NONE_CODE = 'none';

/** What one word of a code names: an effect of a family, or the family having none (`effect` null). */
export interface PictureEffectWord {
  readonly family: PictureEffectFamily;
  readonly effect: PictureEffect | null;
}

/**
 * What one word of a code names, in either case: an effect, a family having none
 * (see {@link PICTURE_EFFECT_NONE_CODE}), or null for a word this version cannot read. Every reading
 * of a code reads its words here.
 */
export function readPictureEffectWord(word: string): PictureEffectWord | null {
  const read = word.trim().toLowerCase();
  const family = familyWordOf(read);
  if (!isFamily(family)) return null;
  if (read.slice(family.length + 1) === PICTURE_EFFECT_NONE_CODE) return { family, effect: null };
  const effect = effectOfWord(read);
  return effect ? { family, effect } : null;
}

/**
 * The effects a code names, family by family. A word this version cannot read is passed over, and
 * of two words of one family the first is taken; a family's having none, `motion:none`, takes its
 * family as an effect would, and lays nothing. Anything but text reads as none, as the field does
 * from a peer of a version that has never heard of it.
 */
export function readPictureEffects(code: unknown): PictureEffect[] {
  const effects: PictureEffect[] = [];
  const taken = new Set<PictureEffectFamily>();
  for (const word of wordsOf(code)) {
    const read = readPictureEffectWord(word);
    if (!read || taken.has(read.family)) continue;
    taken.add(read.family);
    if (read.effect) effects.push(read.effect);
  }
  return inFamilyOrder(effects);
}

/**
 * The code of the effects, family by family; empty for none. The words of `over` whose family this
 * version does not know follow them, so that what a later version lays on the picture outlives an
 * edit made here. A word of a family it knows, but of a kind it does not, goes with the edit.
 */
export function writePictureEffects(effects: readonly PictureEffect[], over: unknown = ''): string {
  const words: string[] = [];
  for (const family of PICTURE_EFFECT_FAMILIES) {
    const effect = effects.find((one) => familyOf(one) === family);
    if (effect) words.push(wordOf(effect));
  }
  const kept = new Set<string>();
  for (const word of wordsOf(over)) {
    const family = familyWordOf(word);
    if (isFamily(family) || kept.has(family)) continue;
    kept.add(family);
    words.push(word);
  }
  return words.join(' ');
}

/** The effects with one more, which takes the place of any of its family. */
export function withPictureEffect(effects: readonly PictureEffect[], effect: PictureEffect): PictureEffect[] {
  return inFamilyOrder([...effects.filter((one) => familyOf(one) !== familyOf(effect)), effect]);
}

/** An effect of a look laid beneath a picture's own effects that shows through them. */
export interface PictureEffectBeneath {
  readonly effect: PictureEffect;
  /** Where in the looks laid beneath the one it comes from stands. */
  readonly from: number;
}

/**
 * The effects of looks laid beneath a code of its own that show through it, in the order the families
 * are laid on: for each family the code has no effect of, the first look's that has one, with where
 * that look stands. This is the one place that says which look a family shows, for the picture and for
 * what tells where it comes from.
 */
export function pictureEffectsBeneath(own: string, beneath: readonly string[]): PictureEffectBeneath[] {
  const shown = readPictureEffects(own);
  const through: PictureEffectBeneath[] = [];
  beneath.forEach((look, from) => {
    for (const effect of readPictureEffects(look)) {
      if (shown.some((one) => familyOf(one) === familyOf(effect))) continue;
      shown.push(effect);
      through.push({ effect, from });
    }
  });
  const rank = (one: PictureEffectBeneath) => PICTURE_EFFECT_FAMILIES.indexOf(familyOf(one.effect));
  return through.sort((a, b) => rank(a) - rank(b));
}

/**
 * The effects a picture shows of a code of its own and of looks laid beneath it, as a code: each
 * family shows the code's own effect where it has one, and else the first look's that has one
 * (`pictureEffectsBeneath`). Where nothing beneath shows through, the code comes back as it is
 * written, words a later version wrote and all; otherwise each family is written once, with the
 * code's words of a family this version does not know after them.
 */
export function pictureLookWith(own: string, beneath: readonly string[]): string {
  const through = pictureEffectsBeneath(own, beneath);
  if (through.length < 1) return own.trim();
  return writePictureEffects([...readPictureEffects(own), ...through.map((one) => one.effect)], own);
}

/** The code of the effects one of the states named in {@link PICTURE_EFFECT_PRESETS} shows a piece in. */
export function pictureEffectPresetCode(preset: PictureEffectPresetId): string {
  return PICTURE_EFFECT_PRESETS.find((one) => one.id === preset)?.code ?? '';
}

/** The state the effects a code names show a piece in, where they are exactly one's; null otherwise. */
export function pictureEffectPresetOf(code: unknown): PictureEffectPresetId | null {
  const known = writePictureEffects(readPictureEffects(code));
  if (!known) return null;
  return PICTURE_EFFECT_PRESETS.find((preset) => preset.code === known)?.id ?? null;
}

/** The colour an effect is drawn in: its own where it can be read, else its kind's. */
export function pictureEffectRgb(effect: PictureEffect): PictureRgb {
  return rgbOf(effect.colour) ?? rgbOf(RULES[effect.kind].colour) ?? BLACK;
}

/** How long an effect takes to come round again, in milliseconds; nought for one that holds still. */
export function pictureEffectPeriodMs(kind: PictureEffectKind): number {
  return RULES[kind].periodMs;
}

/** Whether any of the effects changes as the clock runs, which keeps a picture being drawn. */
export function pictureEffectsMove(effects: readonly PictureEffect[]): boolean {
  return effects.some((effect) => RULES[effect.kind].periodMs > 0);
}

/** How long the effects take to come round again all together, in milliseconds; nought where none moves. */
export function pictureEffectCycleMs(effects: readonly PictureEffect[]): number {
  return effects.reduce((cycle, effect) => {
    const period = RULES[effect.kind].periodMs;
    if (period <= 0) return cycle;
    return cycle > 0 ? (cycle / greatestCommonDivisor(cycle, period)) * period : period;
  }, 0);
}

/**
 * What the effects do to a picture at a moment, `ms` counted on a clock every screen shares, so
 * that every screen shows them in step. Where nothing may move, each effect holds its still look,
 * which keeps what it says: a floating piece still floats, a blinking one is half faded.
 */
export function pictureEffectAt(
  effects: readonly PictureEffect[],
  ms: number,
  look: PictureLook = {}
): PictureEffectSample {
  if (effects.length === 0) return UNCHANGED_PICTURE;
  const at = Number.isFinite(ms) ? ms : 0;
  const still = look.still === true;
  const lying = look.lying === true;
  let matrix = IDENTITY;
  let filter = '';
  let colourRgb = BLACK;
  let colourMix = 0;
  let flashRgb = BLACK;
  let flash = 0;
  let opacity = 1;
  let dx = 0;
  let dy = 0;
  let scale = 1;
  let turn = 0;
  let glow = 0;
  let glowRgb = BLACK;
  let shine = -1;
  let shineRgb = BLACK;

  for (const effect of effects) {
    const wave = still ? 0 : phaseOf(at, RULES[effect.kind].periodMs) * 2 * Math.PI;
    switch (effect.kind) {
      case 'tint':
      case 'silhouette':
        colourRgb = pictureEffectRgb(effect);
        colourMix = COLOUR_MIX[effect.kind] ?? 0;
        break;
      case 'mono':
      case 'sepia':
      case 'dark':
      case 'invert':
        matrix = MATRICES[effect.kind]?.matrix ?? IDENTITY;
        filter = MATRICES[effect.kind]?.filter ?? '';
        break;
      case 'glow':
        glow = 1;
        glowRgb = pictureEffectRgb(effect);
        break;
      case 'ghost':
        opacity *= 0.45;
        break;
      case 'tremble':
        dx = (0.025 * (Math.sin(13 * wave) + Math.sin(17 * wave))) / 2;
        dy = (0.01 * (Math.cos(13 * wave) - Math.cos(17 * wave))) / 2;
        break;
      case 'sway':
        turn = 7 * Math.sin(wave);
        break;
      case 'float': {
        const lift = still ? 0.5 : (1 - Math.cos(wave)) / 2;
        if (lying) scale = 1.05 + 0.07 * lift;
        else dy = 0.03 + 0.06 * lift;
        break;
      }
      case 'pulse':
        scale = pulseAt(wave / (2 * Math.PI));
        break;
      case 'wobble': {
        const lean = still ? 5 / 7 : (1 - Math.sin(wave)) / 2;
        turn = 4 - 14 * lean;
        if (!lying) dy = -0.02 * lean;
        break;
      }
      case 'hop': {
        const rise = Math.abs(Math.sin(wave / 2));
        if (lying) scale = 1 + 0.06 * rise;
        else dy = 0.06 * rise;
        break;
      }
      case 'blink':
        opacity *= still ? 0.65 : 0.65 + 0.35 * Math.cos(wave);
        break;
      case 'flash':
        flash = still ? 0.4 : 0.325 * (1 - Math.cos(wave));
        flashRgb = pictureEffectRgb(effect);
        break;
      case 'shine':
        shine = still ? 0.8 : 0.65 - 0.35 * Math.cos(wave);
        shineRgb = pictureEffectRgb(effect);
        break;
    }
  }

  if (shine >= 0) {
    glowRgb = glow > 0 ? glowRgb : shineRgb;
    glow = shine;
  }
  const mix = 1 - (1 - colourMix) * (1 - flash);
  const mixRgb = mix > 0 ? weighed(colourRgb, (colourMix * (1 - flash)) / mix, flashRgb, flash / mix) : BLACK;
  return {
    matrix,
    filter,
    mixRgb,
    mix,
    opacity,
    dx,
    dy,
    scale,
    turn,
    glow,
    glowRgb,
    glowWidth: glow > 0 ? PICTURE_GLOW_WIDTH : 0,
  };
}

/**
 * A colour of the picture as a sample shows it: changed by the matrix, each channel then held
 * between 0 and 1, and mixed towards the sample's colour. What the table, the page and the video
 * draw must come to this.
 */
export function shadePicture(sample: PictureEffectSample, rgb: PictureRgb): PictureRgb {
  const m = sample.matrix;
  const row = (at: number) => clamp01(m[at] * rgb[0] + m[at + 1] * rgb[1] + m[at + 2] * rgb[2] + m[at + 3]);
  return weighed([row(0), row(4), row(8)], 1 - sample.mix, sample.mixRgb, sample.mix);
}

/**
 * The opacity a picture is drawn at under a sample, `others` being what else thins it, as stealth
 * and a piece looked through do. The effects thin it no further than {@link PICTURE_OPACITY_FLOOR},
 * and never make it more solid than it would be without them.
 */
export function pictureOpacity(sample: PictureEffectSample, others = 1): number {
  return Math.max(Math.min(others, PICTURE_OPACITY_FLOOR), sample.opacity * others);
}

function wordsOf(code: unknown): string[] {
  return typeof code === 'string'
    ? code
        .toLowerCase()
        .split(/\s+/)
        .filter((word) => word.length > 0)
    : [];
}

function familyWordOf(word: string): string {
  const colon = word.indexOf(':');
  return colon < 0 ? word : word.slice(0, colon);
}

function effectOfWord(word: string): PictureEffect | null {
  const family = familyWordOf(word);
  const rest = word.slice(family.length + 1);
  if (family === 'glow') return pictureEffect('glow', rest);
  const slash = rest.indexOf('/');
  const kind = slash < 0 ? rest : rest.slice(0, slash);
  if (!isKind(kind) || RULES[kind].family !== family) return null;
  return pictureEffect(kind, slash < 0 ? '' : rest.slice(slash + 1));
}

function wordOf(effect: PictureEffect): string {
  const { family, colour } = RULES[effect.kind];
  const shade = colour ? effect.colour || colour : '';
  if (effect.kind === 'glow') return `glow:${shade}`;
  return `${family}:${effect.kind}${shade ? `/${shade}` : ''}`;
}

function familyOf(effect: PictureEffect): PictureEffectFamily {
  return RULES[effect.kind].family;
}

function isKind(word: string): word is PictureEffectKind {
  return Object.hasOwn(RULES, word);
}

function isFamily(word: string): word is PictureEffectFamily {
  return (PICTURE_EFFECT_FAMILIES as readonly string[]).includes(word);
}

function inFamilyOrder(effects: readonly PictureEffect[]): PictureEffect[] {
  return PICTURE_EFFECT_FAMILIES.flatMap((family) => effects.filter((effect) => familyOf(effect) === family));
}

function weighed(a: PictureRgb, aWeight: number, b: PictureRgb, bWeight: number): PictureRgb {
  return [a[0] * aWeight + b[0] * bWeight, a[1] * aWeight + b[1] * bWeight, a[2] * aWeight + b[2] * bWeight];
}

function rgbOf(word: string): PictureRgb | null {
  const known = RGB_OF_WORD.get(word);
  if (known !== undefined) return known;
  const hex = NAMED_HEX[word] ?? resolveBuffColor(word);
  const channels = hex ? hexChannels(hex) : null;
  const rgb: PictureRgb | null = channels ? [channels[0] / 255, channels[1] / 255, channels[2] / 255] : null;
  if (RGB_OF_WORD.size >= MOST_WORDS_KEPT) RGB_OF_WORD.clear();
  RGB_OF_WORD.set(word, rgb);
  return rgb;
}

/** Where in its round an effect is at a moment, from 0 up to 1; 0 for one that holds still. */
function phaseOf(ms: number, periodMs: number): number {
  if (periodMs <= 0) return 0;
  return (((ms % periodMs) + periodMs) % periodMs) / periodMs;
}

function pulseAt(phase: number): number {
  for (let index = 1; index < PULSE_KEYS.length; index++) {
    const [to, size] = PULSE_KEYS[index];
    if (phase > to) continue;
    const [from, was] = PULSE_KEYS[index - 1];
    const eased = (1 - Math.cos((Math.PI * (phase - from)) / (to - from))) / 2;
    return was + (size - was) * eased;
  }
  return 1;
}

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b);
}

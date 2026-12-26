import { parseHexColor, rgbToLch } from '@axe/core/util/tonal-color';

/** The plain names a colour can be told by. */
export const COLOUR_NAMES = [
  'red',
  'orange',
  'brown',
  'yellow',
  'green',
  'cyan',
  'blue',
  'purple',
  'pink',
  'white',
  'gray',
  'black',
] as const;

export type ColourName = (typeof COLOUR_NAMES)[number];

/** Where each hue starts on the wheel, in degrees, the first going on from the last. */
const HUES: readonly (readonly [from: number, name: ColourName])[] = [
  [20, 'red'],
  [48, 'orange'],
  [76, 'yellow'],
  [112, 'green'],
  [185, 'cyan'],
  [255, 'blue'],
  [298, 'purple'],
  [335, 'pink'],
];

/** Less colour than this in one, and it is told as a grey. */
const GREY_CHROMA = 11;
/** The bluest a screen can show turns toward purple as it is given more colour than this. */
const VIVID_CHROMA = 100;

/**
 * The plain name of a `#rrggbb` colour, for a swatch to be told by where only its colour shows. An orange or a
 * yellow deep enough is a brown, and a red light enough a pink. Anything else than a colour is told as a grey.
 */
export function colourNameOf(hex: string): ColourName {
  const rgb = parseHexColor(hex);
  if (!rgb) return 'gray';
  const { tone, chroma, hue } = rgbToLch(rgb);
  if (chroma < GREY_CHROMA) return tone > 92 ? 'white' : tone < 18 ? 'black' : 'gray';
  const name = HUES.filter(([from]) => hue >= from).at(-1)?.[1] ?? 'pink';
  if (name === 'purple' && chroma > VIVID_CHROMA && hue < 310) return 'blue';
  if ((name === 'orange' || name === 'yellow') && tone < 48) return 'brown';
  return name === 'red' && tone > 78 ? 'pink' : name;
}

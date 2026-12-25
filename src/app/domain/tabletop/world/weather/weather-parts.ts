/**
 * How fast something in the air goes, in table pixels a second: along the way the wind blows, up, and
 * across the wind to its right.
 */
export type WindPace = readonly [along: number, up: number, across: number];

/** Colours the things of a part come in, as `#rrggbb`: each thing in one of them. */
export type WeatherColours = readonly string[];

/** What every part made of many small things says: how many there are to a square a thousand pixels across, laid at full density. */
interface Scattered {
  readonly perMegapixel: number;
}

/** What every part drifting through the air says: how it goes, and how far it sways to either side of its way. */
interface Drifting extends Scattered {
  readonly pace: WindPace;
  /** How far apart the paces of two of them may be, as a share of the pace. */
  readonly paceSpread?: number;
  readonly swayPx?: number;
  /** How many times as quickly as a flake one sways. */
  readonly swayRate?: number;
  /** How high up they reach, in table pixels; left out, as high as the weather does. */
  readonly topPx?: number;
  /** The shares of that height they fade out over at its foot and at its top. */
  readonly fadeLow?: number;
  readonly fadeTop?: number;
}

/** Drops drawn long along the way they go, and round flakes and motes. */
export interface WeatherDrops extends Drifting {
  readonly part: 'drops';
  readonly form: 'streak' | 'flake';
  readonly widthPx: number;
  /** How long a streak is, in table pixels, or how many times as long as wide a flake is drawn along its way. */
  readonly lengthPx?: number;
  readonly stretch?: number;
  readonly colours: WeatherColours;
  /** The share of them in the first of two colours. */
  readonly firstShare?: number;
  /** Whether the first colour turns to the second as they climb, rather than each keeping one. */
  readonly turnsAsItClimbs?: boolean;
  readonly opacity: number;
  /** How far from its middle a flake stays whole, as a share of it. */
  readonly edge?: number;
  /** How much larger than the rest the largest are, and how rare the large ones are. */
  readonly sizeSpread?: number;
  readonly sizeBias?: number;
  /** Whether they are light laid over what is behind them, with a bright point in a soft halo. */
  readonly alight?: boolean;
  /** How strongly they spill their light round them. */
  readonly glow?: number;
  /** How quickly they go bright and dark, how dark they get and how short the bright moment is. */
  readonly blink?: { readonly rate: number; readonly low: number; readonly sharp?: number };
  /** How much thinner they fall between the gusts than in them, from 0 for not at all. */
  readonly gusts?: number;
}

/** The outlines what flutters is cut to. */
export type WeatherCardShape = 'petal' | 'leaf' | 'feather' | 'paper';

/** Flat things turning over and over as they drift: petals, leaves, feathers and slips of paper. */
export interface WeatherCards extends Drifting {
  readonly part: 'cards';
  readonly shape: WeatherCardShape;
  readonly sizePx: number;
  /** How wide one is beside its length. */
  readonly aspect?: number;
  /** How quickly they turn over. */
  readonly spin: number;
  readonly colours: WeatherColours;
  readonly opacity?: number;
}

/** The same lying where they have fallen, as much of them as the ground is changed. */
export interface WeatherLitter extends Scattered {
  readonly part: 'litter';
  readonly shape: WeatherCardShape;
  readonly sizePx: number;
  readonly aspect?: number;
  readonly colours: WeatherColours;
}

/** Rings spreading where drops land, and what they throw up. */
export interface WeatherSplash extends Scattered {
  readonly part: 'splash';
  readonly radiusPx: number;
  readonly lifeSeconds: number;
  /** How high what is thrown up goes, in table pixels. */
  readonly crownPx: number;
  readonly colour: string;
  readonly opacity: number;
}

/** Stones of ice that strike the ground and bounce twice. */
export interface WeatherHail extends Scattered {
  readonly part: 'hail';
  readonly sizePx: number;
}

/** Fire coming down with a tail of flame, and what flies up where it lands. */
export interface WeatherFires extends Scattered {
  readonly part: 'fires';
  readonly widthPx: number;
  readonly lengthPx: number;
}

/** Butterflies wandering about, beating their wings. */
export interface WeatherButterflies extends Scattered {
  readonly part: 'butterflies';
  readonly sizePx: number;
  readonly colours: WeatherColours;
}

/** Bubbles of soap, their film turning through its colours. */
export interface WeatherBubbles extends Drifting {
  readonly part: 'bubbles';
  readonly sizePx: number;
}

/** Crystals of ice hanging in the air, each flashing as it turns. */
export interface WeatherCrystals extends Drifting {
  readonly part: 'crystals';
  readonly sizePx: number;
}

/** Fireflies wandering low, dark for a while between their lights. */
export interface WeatherFireflies extends Scattered {
  readonly part: 'fireflies';
  readonly sizePx: number;
}

/** Sheets of fog, smoke or driven dust lying one over another through the air. */
export interface WeatherMist {
  readonly part: 'mist';
  readonly sheets: number;
  /** How high the lowest and the highest hang, in table pixels; those near the floor follow the ground. */
  readonly lowPx: number;
  readonly highPx: number;
  /** The colour of its tops, and of its hollows. */
  readonly colour: string;
  readonly deep: string;
  /** How far apart its clouds are, in table pixels, and how many times as far along the wind. */
  readonly scalePx: number;
  readonly stretch?: number;
  /** How fast it is carried along the wind and across it, in table pixels a second. */
  readonly drift: readonly [along: number, across: number];
  readonly opacity: number;
  /** How thick a cloud has to be to show, and to show whole, from 0 to 1. */
  readonly from?: number;
  readonly to?: number;
  /** How much thinner the highest sheet is than the lowest. */
  readonly thins?: number;
}

/** Wind drawn as long bent strokes. */
export interface WeatherGusts extends Drifting {
  readonly part: 'gusts';
  readonly lengthPx: number;
  readonly widthPx: number;
  readonly colour: string;
  readonly opacity: number;
}

/** Shafts of light leaning down out of the sky. */
export interface WeatherShafts extends Scattered {
  readonly part: 'shafts';
  readonly widthPx: number;
  readonly lengthPx: number;
  readonly colour: string;
  readonly opacity: number;
}

/** Ground made wet: darker, with still water in its hollows. */
export interface WeatherWet {
  readonly part: 'wet';
  /** How deep a hollow has to be to hold water, from 0 to 1. */
  readonly pool: number;
  /** What the water shows of the sky. */
  readonly sky: string;
  readonly dark: number;
  readonly opacity: number;
}

/** Snow or ash lying on the ground, deepest where it has drifted. */
export interface WeatherCover {
  readonly part: 'cover';
  readonly of: 'snow' | 'ash';
  /** Where it starts to lie, from 0 for everywhere to 1 for nowhere. */
  readonly from: number;
  readonly opacity: number;
}

/**
 * Light and shade moving over the ground: the shadows of clouds, light through leaves, the red of a
 * fire, the light of an aurora, or the lines of a grid with a wave of light running out over them.
 */
export interface WeatherShade {
  readonly part: 'shade';
  readonly of: 'clouds' | 'leaves' | 'fire' | 'aurora' | 'grid';
  readonly opacity: number;
}

/** Curtains of light hanging in the sky over the far side of the board. */
export interface WeatherCurtains {
  readonly part: 'curtains';
  readonly colours: readonly [foot: string, middle: string, top: string];
  readonly opacity: number;
}

/** A rainbow standing over the far side of the board. */
export interface WeatherRainbow {
  readonly part: 'rainbow';
  readonly opacity: number;
}

/** Stars falling across the sky over the far side of the board. */
export interface WeatherMeteors {
  readonly part: 'meteors';
  readonly count: number;
  readonly lengthPx: number;
  readonly widthPx: number;
}

/** Lightning striking beyond the far side of the board. */
export interface WeatherBolts {
  readonly part: 'bolts';
}

/** Columns of signs streaming down. */
export interface WeatherSigns extends Scattered {
  readonly part: 'signs';
  readonly sizePx: number;
  readonly colour: string;
}

/** One of the things weather is put together from. */
export type WeatherPart =
  | WeatherDrops
  | WeatherCards
  | WeatherLitter
  | WeatherSplash
  | WeatherHail
  | WeatherFires
  | WeatherButterflies
  | WeatherBubbles
  | WeatherCrystals
  | WeatherFireflies
  | WeatherMist
  | WeatherGusts
  | WeatherShafts
  | WeatherWet
  | WeatherCover
  | WeatherShade
  | WeatherCurtains
  | WeatherRainbow
  | WeatherMeteors
  | WeatherBolts
  | WeatherSigns;

/** How the light and the sky over the table are while the weather is on it. */
export interface WeatherAir {
  /** How much of the light of the sky is left, 1 for all of it, and the colour it is tinged with. */
  readonly light: number;
  readonly tinge: string;
  /** How far the sky drawn over a table is lost behind clouds of a colour, or turned to night, from 0 to 1. */
  readonly overcast?: { readonly share: number; readonly colour: string };
  readonly night?: number;
}

/** What one kind of weather over the whole map looks like. */
export interface WeatherLook {
  readonly air: WeatherAir;
  readonly parts: readonly WeatherPart[];
  /** Whether everything in it goes slowly, so that it is drawn as seldom as water is. */
  readonly slow?: boolean;
}

/** The parts that change the ground and stay: what the change of the ground is set for. */
const LAID_ON_GROUND: readonly WeatherPart['part'][] = ['wet', 'cover', 'litter', 'splash'];

/** Whether a part is there for the ground it changes, and is gone where the ground is left as it is. */
export function changesGround(part: WeatherPart): boolean {
  return LAID_ON_GROUND.includes(part.part);
}

/** The parts still there where nothing may move: the ground as it is changed, and what the air is filled with. */
const STANDS_STILL: readonly WeatherPart['part'][] = ['wet', 'cover', 'litter', 'mist', 'shade'];

/** Whether a part tells something of the table even where nothing moves, and so stays where motion is turned off. */
export function staysWithoutMotion(part: WeatherPart): boolean {
  return STANDS_STILL.includes(part.part);
}

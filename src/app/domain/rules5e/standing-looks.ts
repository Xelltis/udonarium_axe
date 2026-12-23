import {
  type Battle,
  type BattleSide,
  type Fighter,
  fighterOf,
  spellLeft,
  type StandingShell,
  type StandingSpell,
  type StandingWall,
  wallStandsOn,
} from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { cellsOfCharge, isCharged, placeOfCharge } from '@axe/domain/rules5e/charges';
import { leftIdOf } from '@axe/domain/rules5e/dispel';
import { coverOf } from '@axe/domain/rules5e/light-sources';
import { handSpaceOf } from '@axe/domain/rules5e/made-hands';
import { seesThrough } from '@axe/domain/rules5e/mere-images';
import type { DamageKind, HitEffect, LayerColour, Spell } from '@axe/domain/rules5e/rules-data';
import { cellsOfStanding } from '@axe/domain/rules5e/standing-spells';
import { highOfWave } from '@axe/domain/rules5e/tides';
import { knowsOf } from '@axe/domain/rules5e/trodden-ground';
import { closesOver } from '@axe/domain/rules5e/wall-forms';
import type { SpellStuff } from '@axe/domain/tabletop/world/spell-walls';

/** The little pictures of what stands or hangs somewhere of a spell with nothing of it on the ground but that. */
export const SPELL_SIGNS = [
  'shield',
  'sword',
  'hand',
  'hound',
  'flame',
  'bolt',
  'spark',
  'spirit',
  'moon',
  'rise',
  'eye',
] as const;
export type SpellSign = (typeof SPELL_SIGNS)[number];

/**
 * A wall of a spell as it is seen: the cells it runs over in order, those of them it stands on now, what of and how
 * high in feet it stands, from how high up; as a sheet run through them, a dome over them, a globe about them, a block
 * of them, a slab lying on them, or steps going down over them from another cell; and the colours of the bands it is
 * in, from the ground up.
 */
export interface WallSeen {
  readonly stuff: SpellStuff;
  readonly as: 'sheet' | 'dome' | 'globe' | 'block' | 'slab' | 'steps';
  readonly run: readonly number[];
  readonly on: readonly number[];
  readonly feet: number;
  readonly up?: number;
  readonly from?: number;
  readonly bands?: readonly string[];
  /** Whether blocks of the table stand for it, so that it is only told of and not drawn (see `StandingWall.built`). */
  readonly built?: true;
}

/**
 * Cells of the ground a spell colours: in what, how thickly, and whether an edge is drawn round them, whole or broken.
 */
export interface FloorSeen {
  readonly cells: readonly number[];
  readonly colour: string;
  readonly opacity: number;
  readonly edge?: 'whole' | 'broken';
  /** The colour the edge is drawn in, where that is not its own, which would not tell. */
  readonly rim?: string;
}

/** The picture of something of a spell over the space it is in, in a frame where it fills that. */
export interface SignSeen {
  readonly sign: SpellSign;
  readonly at: number;
  readonly span: number;
  readonly colour: string;
  readonly framed?: true;
}

/** What a spell left on the board, as everybody at the table sees it. */
export interface SpellSeen {
  readonly id: string;
  readonly spell: string;
  readonly from: string;
  /** The rounds it has left; nothing for one that lasts until ended. */
  readonly turns: number;
  /** Whether it is the image of something that none of those looking on has made out to be no more. */
  readonly passes?: true;
  readonly walls: readonly WallSeen[];
  readonly floors: readonly FloorSeen[];
  readonly signs: readonly SignSeen[];
  /** What of it may be broken: the cells of each part, the hit points that has left, and those it had. */
  readonly breaks: readonly { readonly cells: readonly number[]; readonly hp: number; readonly most: number }[];
  /** Every cell anything of it is seen on, for it to be pointed at. */
  readonly cells: readonly number[];
}

/** The highest a wall is drawn, in feet, so that one of the greatest does not hide the board behind it. */
const MOST_FEET = 20;

/** How high what lies flat is drawn, in feet. */
const SLAB_FEET = 0.6;

/**
 * How high the first of the steps down into a pit is drawn, in feet, the picture of that lying as high as the floor.
 */
const STEPS_FEET = 2.4;

/** The colour each kind of damage is told in. */
const BY_DAMAGE: Readonly<Record<DamageKind, string>> = {
  acid: '#a4c639',
  bludgeoning: '#b3a48f',
  cold: '#9ed7ff',
  fire: '#ff8a2b',
  force: '#b794ff',
  lightning: '#ffe45c',
  necrotic: '#7d5a92',
  piercing: '#93a0ad',
  poison: '#74b84c',
  psychic: '#e87fcf',
  radiant: '#ffe6a0',
  slashing: '#c6d0da',
  thunder: '#8fb4ea',
};

/** The colour each school of magic is told in, for a spell that harms nobody. */
const BY_SCHOOL: Readonly<Record<string, string>> = {
  abjuration: '#6db3ff',
  conjuration: '#7fcfa6',
  divination: '#c9d4ff',
  enchantment: '#f29ec4',
  evocation: '#ffb562',
  illusion: '#b6a4e6',
  necromancy: '#8c7a9c',
  transmutation: '#d7b06c',
};

const FOG = '#b7bdc6';
const DARKNESS = '#15121f';
const IRON = '#8f959c';
const CORD = '#a48d62';
const VENOM = '#6f9f4a';
const EDGE_OF_DARKNESS = '#7a6bb0';
const WEBS = '#ebebe2';
const WATER = '#4c9fd4';
const WIND = '#e9f1f4';
const LIGHT = '#fff0bd';
const GOLD = '#f2c14e';
/** What the image of something is drawn as to those who take it for that. */
const TAKEN_FOR_REAL = '#a59c90';
/** What shows where a thing with a spell of light or darkness on it lies while that is covered. */
const COVERED = '#7d7870';

/** The colours of the spells that are of a stuff of their own, which neither their harm nor their school tells. */
const OF_ITS_OWN: Readonly<Record<string, string>> = {
  moonbeam: '#dfe7f7',
  'guardian-of-faith': GOLD,
  'call-lightning': '#7c8aa6',
  'storm-of-vengeance': '#65718c',
  'black-tentacles': '#4b3b63',
  'insect-plague': '#8a7436',
  grease: '#8b7136',
  entangle: '#5b9443',
  'spike-growth': '#7e8f3f',
  earthquake: '#94714a',
  'reverse-gravity': '#cbb6ff',
  silence: '#8797bd',
  'wall-of-stone': '#8f8c86',
  'wall-of-thorns': '#4a7030',
  'wall-of-force': '#b794ff',
  forcecage: '#b794ff',
  'resilient-sphere': '#b794ff',
  'tiny-hut': '#b794ff',
  'blade-barrier': '#cfd8e2',
  'wind-wall': WIND,
  'prismatic-wall': '#e3a7ff',
  gate: '#8f6fe0',
  'stinking-cloud': '#b3b04c',
  'gear/caltrops/lay': IRON,
  'gear/ball-bearings/lay': '#b6c0c9',
  'gear/hunting-trap/lay': '#7c6a58',
  'gear/oil/pour': '#5b4a2e',
  'gear/net/lay': CORD,
  'gear/rope/lay': CORD,
  'gear/silk-rope/lay': CORD,
  'gear/chain/lay': IRON,
  'gear/manacles/lay': IRON,
  'gear/device-toy/lay': '#d8b25a',
  'gear/crawler-mucus/smear': VENOM,
  'gear/oil-of-taggit/smear': VENOM,
};

/** What the walls are made of that say it neither by their layers nor by being of stone or a gate. */
const STUFF_OF: Readonly<Record<string, SpellStuff>> = {
  'wall-of-fire': 'flame',
  'wall-of-ice': 'ice',
  'wall-of-stone': 'stone',
  'wall-of-thorns': 'thorns',
  'wall-of-force': 'force',
  'blade-barrier': 'blades',
  'wind-wall': 'wind',
};

const STUFF_BY_DAMAGE: Partial<Readonly<Record<DamageKind, SpellStuff>>> = {
  fire: 'flame',
  cold: 'ice',
  slashing: 'blades',
  piercing: 'thorns',
  bludgeoning: 'stone',
};

/** The colours of the layers of a prismatic wall. */
export const BAND_OF: Readonly<Record<LayerColour, string>> = {
  red: '#ff4b45',
  orange: '#ff9234',
  yellow: '#ffe14d',
  green: '#4fd267',
  blue: '#4a8dff',
  indigo: '#5a50d6',
  violet: '#b05cf0',
};

const SIGN_OF: Readonly<Record<string, SpellSign>> = {
  'guardian-of-faith': 'shield',
  'spiritual-weapon': 'sword',
  'arcane-sword': 'sword',
  'faithful-hound': 'hound',
  'flaming-sphere': 'flame',
  'call-lightning': 'bolt',
  'storm-of-vengeance': 'bolt',
  moonbeam: 'moon',
  'reverse-gravity': 'rise',
  'arcane-eye': 'eye',
  clairvoyance: 'eye',
  scrying: 'eye',
  mislead: 'spirit',
  'delayed-blast-fireball': 'spark',
  'freezing-sphere': 'spark',
};

/** What nobody but who cast it sees. */
const UNSEEN_BY_OTHERS: ReadonlySet<string> = new Set(['faithful-hound', 'arcane-eye', 'clairvoyance', 'scrying']);

/** The first kind of damage a spell deals in any way of its doing, where it deals any. */
function damageOf({ fail, hit, both, stays, damage }: Spell): DamageKind | undefined {
  const dealt = [fail, hit, both, stays?.holds].flatMap((one: HitEffect | undefined) => one?.damage ?? []);
  const type = [...dealt, ...(damage ?? [])][0]?.type;
  const first = Array.isArray(type) ? type[0] : type;
  return first === 'same' ? undefined : first;
}

/** The colour what a spell leaves is told in: that of its stuff, or else of the harm it does, or else of its school. */
export function colourOfSpell(spell: Spell): string {
  const own = OF_ITS_OWN[spell.id];
  if (own) return own;
  if (spell.dark) return DARKNESS;
  if (spell.madeOf) return spell.madeOf === 'webs' ? WEBS : BY_DAMAGE.cold;
  if (spell.tide || spell.wave) return WATER;
  const harm = damageOf(spell);
  if (spell.underwater && spell.obscures) return DARKNESS;
  if (harm) return BY_DAMAGE[harm];
  if (spell.wind) return WIND;
  if (spell.sheds) return LIGHT;
  if (spell.obscures) return FOG;
  return BY_SCHOOL[spell.school] ?? FOG;
}

/** What the wall of a spell is made of. */
export function stuffOfWall(spell: Spell): SpellStuff {
  const { wall } = spell;
  if (wall?.gate) return 'gate';
  if (wall?.layers) return 'prism';
  if (wall?.stone) return 'stone';
  const harm = damageOf(spell);
  return STUFF_OF[spell.id] ?? (harm && STUFF_BY_DAMAGE[harm]) ?? 'force';
}

/** The wall of a spell as it is seen, standing on some of the cells it runs over. */
export function wallSeen(
  spell: Spell,
  wall: Pick<StandingWall, 'cells' | 'form' | 'high' | 'up' | 'flat' | 'broken'> & {
    slopes?: { readonly from: number };
  },
  on: readonly number[]
): WallSeen {
  const { cells, form, high, up, flat, slopes, broken = 0 } = wall;
  const layers = spell.wall?.layers;
  return {
    stuff: stuffOfWall(spell),
    as: slopes
      ? 'steps'
      : flat
        ? 'slab'
        : closesOver(form) || (form === 'ring' && layers !== undefined)
          ? 'dome'
          : 'sheet',
    run: cells,
    on,
    feet: slopes ? STEPS_FEET : flat ? SLAB_FEET : Math.min(MOST_FEET, high),
    ...(up ? { up } : {}),
    ...(slopes ? { from: slopes.from } : {}),
    ...(layers ? { bands: layers.slice(broken).map(({ colour }) => BAND_OF[colour]) } : {}),
  };
}

/** The force of a spell as it is seen, shutting a square of the board in. */
export function shellSeen(
  { ground: { grid } }: Battle,
  { wall }: Spell,
  shell: Pick<StandingShell, 'at' | 'span' | 'up' | 'whom'> & { gaps?: readonly number[]; stilled?: readonly number[] }
): WallSeen {
  const { at, span, up, whom, gaps = [], stilled = [] } = shell;
  const cells = footprintOf(grid, { at, span });
  const open = new Set([...gaps, ...stilled]);
  return {
    stuff: 'force',
    as: wall ? 'globe' : whom === undefined ? 'block' : 'dome',
    run: cells,
    on: cells.filter((cell) => !open.has(cell)),
    feet: Math.min(MOST_FEET, span * FEET_A_CELL),
    ...(up ? { up } : {}),
  };
}

/**
 * The walls a spell left standing: the one it raised, the force it shut a square in with, the dome it is, the wave it
 * is, or the ice lying on the water it froze.
 */
function wallsOf(battle: Battle, standing: StandingSpell, spell: Spell, lies: readonly number[]): WallSeen[] {
  const { wall, shell, ice } = standing;
  if (ice) return [{ stuff: 'ice', as: 'slab', run: lies, on: lies, feet: SLAB_FEET }];
  if (wall) return [{ ...wallSeen(spell, wall, wallStandsOn(wall)), ...(wall.built ? { built: true as const } : {}) }];
  if (shell) return [shellSeen(battle, spell, shell)];
  if (lies.length < 1) return [];
  if (spell.dome) {
    const feet = Math.min(MOST_FEET, spell.area?.size ?? FEET_A_CELL);
    return [{ stuff: 'force', as: 'dome', run: lies, on: lies, feet }];
  }
  if (!spell.wave) return [];
  const feet = Math.min(MOST_FEET, highOfWave(spell, standing));
  return feet > 0 ? [{ stuff: 'water', as: 'block', run: lies, on: lies, feet }] : [];
}

/** How thickly the ground a spell lies on is coloured. */
function thicknessOf(spell: Spell): number {
  if (spell.dark) return 0.55;
  if (spell.obscures === 'heavy') return 0.42;
  if (isLightAlone(spell) || spell.forbids) return 0.1;
  return 0.26;
}

/** Whether a spell leaves nothing but light. */
function isLightAlone(spell: Spell): boolean {
  return spell.sheds !== undefined && !spell.wall && damageOf(spell) === undefined;
}

/**
 * The ground a spell left colours: where it lies, off its burning side, where it burns, and the way it opened; and what
 * would be come over by what hangs there to go off later.
 */
function floorsOf(battle: Battle, standing: StandingSpell, spell: Spell, lies: readonly number[]): FloorSeen[] {
  const colour = colourOfSpell(spell);
  const { wall, passage, alight = [], charge, ice } = standing;
  if (ice) return [];
  if (charge) {
    const cells = spell.charge?.inHand ? [] : cellsOfCharge(battle, standing);
    return cells.length > 0 ? [{ cells, colour, opacity: 0.12, edge: 'broken' }] : [];
  }
  const walled = new Set(wall ? wallStandsOn(wall) : []);
  const past = lies.filter((cell) => !walled.has(cell));
  const about = new Set(lies);
  const band = wall?.side
    ? [...cellsOfStanding(battle, standing, 'end')].filter((cell) => !about.has(cell) && !walled.has(cell))
    : [];
  const edge = spell.camouflaged || standing.glyph ? ('broken' as const) : ('whole' as const);
  const rim = colour === DARKNESS ? { rim: EDGE_OF_DARKNESS } : {};
  const floors: FloorSeen[] = [
    { cells: [...walled], colour, opacity: wall?.flat ? 0.4 : 0.3, ...(wall?.flat ? { edge } : {}) },
    { cells: past, colour, opacity: thicknessOf(spell), ...(isLightAlone(spell) ? {} : { edge }), ...rim },
    { cells: band, colour, opacity: 0.17, edge: 'broken' },
    { cells: passage?.cells ?? [], colour, opacity: 0.3, edge: 'broken' },
    { cells: alight.flatMap(({ cells }) => cells), colour: BY_DAMAGE.fire, opacity: 0.45 },
  ];
  return floors.filter(({ cells }) => cells.length > 0);
}

/** The pictures of what stands or hangs somewhere of a spell. */
function signsOf(battle: Battle, standing: StandingSpell, spell: Spell): SignSeen[] {
  const { hand, at, points, fills, double, ice } = standing;
  if (ice) return [];
  const colour = colourOfSpell(spell);
  const centre = isCharged(standing) ? placeOfCharge(battle, standing) : standing.centre;
  if (hand)
    return [{ sign: 'hand', at: handSpaceOf(standing).at, span: handSpaceOf(standing).span, colour, framed: true }];
  const sign = SIGN_OF[spell.id];
  if (fills) return [{ sign: sign ?? 'spirit', at: fills.at, span: fills.span, colour, framed: true }];
  if (points) return points.map((one) => ({ sign: 'spark' as const, at: one, span: 1, colour }));
  if (at !== undefined) return [{ sign: sign ?? 'spirit', at, span: 1, colour, framed: true }];
  if (centre === undefined) return [];
  if (standing.covered) return [{ sign: 'spark', at: centre, span: 1, colour: COVERED }];
  if (sign) return [{ sign, at: centre, span: double?.span ?? spell.area?.span ?? 1, colour }];
  return isLightAlone(spell) ? [{ sign: 'spark', at: centre, span: 1, colour }] : [];
}

/** Whether somebody sees what a spell left at all: whoever knows it lies there, of what does not hide itself. */
function isSeenBy(battle: Battle, standing: StandingSpell, fighter: Fighter): boolean {
  if (standing.from === fighter.id) return true;
  return !UNSEEN_BY_OTHERS.has(standing.spell) && knowsOf(battle, standing, fighter);
}

/**
 * What a spell left on the board as those of a side see it between them, or nothing where there is nothing of it to
 * see: it lies nowhere, is but a sound, or none of them knows of it. Everybody at the table sees what the side they
 * play for does, whoever they play.
 */
export function spellSeen(battle: Battle, standing: StandingSpell, side: BattleSide = 'party'): SpellSeen | null {
  const spell = spellLeft(battle.spellOf, standing);
  if (!spell || spell.illusory === 'sound') return null;
  const own = battle.fighters.filter((one) => one.side === side);
  const isOurs = fighterOf(battle, standing.from)?.side === side;
  if (!isOurs && !own.some((one) => isSeenBy(battle, standing, one))) return null;
  const passes = spell.illusory === 'image' && !isOurs && !own.some((one) => seesThrough(standing, one));
  const lying = [...cellsOfStanding(battle, standing)];
  const lies = lying.length > 0 || standing.wall ? lying : coverOf(battle, standing, spell);
  const walls = wallsOf(battle, standing, spell, lies);
  const floors = floorsOf(battle, standing, spell, lies).map((one) =>
    passes ? { ...one, colour: TAKEN_FOR_REAL } : one
  );
  const signs = signsOf(battle, standing, spell);
  if (walls.length + floors.length + signs.length < 1) return null;
  const { grid } = battle.ground;
  const cells = new Set([
    ...walls.flatMap(({ on }) => on),
    ...floors.filter(({ cells: many, edge }) => edge !== undefined || many.length <= FEW).flatMap((one) => one.cells),
    ...signs.flatMap((one) => footprintOf(grid, one)),
  ]);
  return {
    id: leftIdOf(standing),
    spell: standing.spell,
    from: standing.from,
    turns: standing.turns,
    ...(passes ? { passes: true as const } : {}),
    walls,
    floors,
    signs,
    breaks: breaksOf(battle, standing, spell),
    cells: [...cells],
  };
}

/** What of a spell may be struck and broken: the sections of its wall that stand, or the hand it made. */
function breaksOf(battle: Battle, standing: StandingSpell, { wall }: Spell): SpellSeen['breaks'] {
  const { hand, wall: raised, from } = standing;
  if (hand) {
    const cells = footprintOf(battle.ground.grid, handSpaceOf(standing));
    return [{ cells, hp: hand.hp, most: fighterOf(battle, from)?.maxHp ?? hand.hp }];
  }
  const most = wall?.sections?.hp ?? 0;
  return (raised?.sections ?? []).filter(({ hp }) => hp > 0).map(({ cells, hp }) => ({ cells, hp, most }));
}

/** The most cells ground coloured with no edge has for it to be pointed at: past that it is no more than light. */
const FEW = 9;

/** What every spell left on the board, as {@link spellSeen} has it, those of one name told apart by their number. */
export function spellsSeen(battle: Battle, side: BattleSide = 'party'): SpellSeen[] {
  const counted = new Map<string, number>();
  const left = battle.standing.flatMap((standing) => {
    const seen = spellSeen(battle, standing, side);
    if (!seen) return [];
    const nth = counted.get(seen.id) ?? 0;
    counted.set(seen.id, nth + 1);
    return [nth === 0 ? seen : { ...seen, id: `${seen.id}#${nth}` }];
  });
  return [...left, ...phantasmsSeen(battle, side)];
}

/**
 * The phantasms before the minds of some, each where it was put (see `Festering.stands`), as those of a side see them
 * between them: whoever it is shown to and whoever shows it, and nobody else.
 */
function phantasmsSeen(battle: Battle, side: BattleSide): SpellSeen[] {
  return battle.fighters.flatMap((fighter) =>
    fighter.effects.flatMap(({ name, from, turns, festers }): SpellSeen[] => {
      const isOurs = [fighter, fighterOf(battle, from)].some((one) => one?.side === side);
      const spell = battle.spellOf(name);
      if (!festers?.place || !spell || !isOurs) return [];
      const { at, span } = festers.place;
      const cells = footprintOf(battle.ground.grid, { at, span });
      const colour = colourOfSpell(spell);
      return [
        {
          id: [name, from, fighter.id].join('@'),
          spell: name,
          from,
          turns: turns ?? spell.lasts ?? 0,
          walls: [],
          floors: [{ cells, colour, opacity: 0.3, edge: 'broken' }],
          signs: [{ sign: 'spirit', at, span, colour, framed: true }],
          breaks: [],
          cells,
        },
      ];
    })
  );
}

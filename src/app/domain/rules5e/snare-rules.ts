import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Snare, SnareKind } from '@axe/domain/rules5e/snares';

/**
 * What the sample traps of either book are, trap by trap: how hard each strikes, what gives it away and by which check,
 * and how it is put out of action. Nothing here does any of it (see `snares.ts`).
 */

/** How much harm a trap is meant to do by the older rules, from what hardly hurts to what is likely to kill. */
export const SNARE_DANGERS = ['setback', 'dangerous', 'deadly'] as const;
export type SnareDanger = (typeof SNARE_DANGERS)[number];

/**
 * What lies over a pit by the older rules: a cloth strewn with dirt, a lid that swings open and stays so, or one a spring
 * shuts again over whoever has fallen in.
 */
export const SNARE_COVERS = ['cloth', 'lid', 'sprung'] as const;
export type SnareCover = (typeof SNARE_COVERS)[number];

/** What there is to be found of a trap. */
export const SNARE_CLUES = [
  /** The ceiling in a bad way, which anybody sees who looks at it. */
  'ceiling',
  /** The trip wire. */
  'wire',
  /** The plate in the floor. */
  'plate',
  /** The cloth over a pit. */
  'cloth',
  /** A stretch of floor nobody walks over. */
  'worn',
  /** The lid of a pit. */
  'lid',
  /** The holes in the walls. */
  'holes',
  /** The tiny glyph on the statue. */
  'glyph',
  /** What that glyph means. */
  'meaning',
  /** The spell woven into it. */
  'weave',
  /** The needle in the lock. */
  'needle',
  /** The trapdoor in the ceiling, and the plate under it. */
  'hatch',
  /** The face of stone with a mouth full of darkness. */
  'face',
  /** What is in that mouth. */
  'sphere',
  /** The sign drawn on the floor, and the spell woven into that. */
  'sign',
  'sign-weave',
] as const;
export type SnareClueId = (typeof SNARE_CLUES)[number];

/** One thing that gives a trap away. */
export interface SnareClue {
  readonly id: SnareClueId;
  /** The check that finds it, or that anybody finds it who sees it. */
  readonly by: 'perception' | 'investigation' | 'arcana' | 'sight';
  readonly dc: number;
  /** Whether it is on what the trap comes out of, and has to be looked at from within so many feet. */
  readonly onSource?: number;
  /** What has to have been found before there is anything of it to look into. */
  readonly after?: SnareClueId;
  /** Whether it says nothing of where one had better not tread. */
  readonly blind?: true;
}

/** The ways a trap is put out of action, and of setting one off on purpose. */
export const SNARE_STOPS = [
  'cut',
  'wedge',
  'plug',
  'deface',
  'unweave',
  'draw',
  'knock-over',
  /** Holding back a stone that rolls. */
  'hold-back',
  /** Prying open a lid a spring shut, and taking that spring apart from within. */
  'pry',
  'unspring',
  /** Scraping a sign off the floor. */
  'scrape',
] as const;
export type SnareStopId = (typeof SNARE_STOPS)[number];

/**
 * What one has to have to hand for it: a spike or the like, wax or cloth, anything with an edge to it, or thieves’ tools.
 */
export type SnareNeed = 'spike' | 'stuffing' | 'edge' | 'tools';

/** One way of putting a trap out of action. */
export interface SnareStop {
  readonly id: SnareStopId;
  /** What has to have been found of it for one to try: any of these. */
  readonly after: readonly SnareClueId[];
  /**
   * What it takes: thieves’ tools and a nimble hand, knowing about magic, or strength; no roll at all where it is left
   * out.
   */
  readonly check?: 'tools' | 'arcana' | 'might';
  readonly dc?: number;
  /** What one has to have to hand. With a check with thieves’ tools, an edge does in place of those. */
  readonly needs?: SnareNeed;
  /** Whether the trap goes off where the roll fails, or whatever happens. */
  readonly slips?: true;
  readonly springs?: true;
  /**
   * Whether it is done at what the trap comes out of, by the walls it shoots out of, at the stone it let go, or from
   * within it, rather than where one treads.
   */
  readonly where?: 'source' | 'walls' | 'stone' | 'within';
}

/** How hard a trap strikes. */
export interface SnareForce {
  /** The save against it. */
  readonly dc: number;
  /** The dice of what it does, and of the poison on it besides. */
  readonly dice?: string;
  readonly venom?: string;
  /** What is added to its attacks. */
  readonly toHit?: number;
}

/** What the older book has a trap of each danger go by: its saves, its attacks, and the dice of its harm by tier. */
const DANGERS: Readonly<
  Record<SnareDanger, { dc: readonly [number, number]; toHit: readonly [number, number]; dice: readonly string[] }>
> = {
  setback: { dc: [10, 11], toHit: [3, 5], dice: ['1d10', '2d10', '4d10', '10d10'] },
  dangerous: { dc: [12, 15], toHit: [6, 8], dice: ['2d10', '4d10', '10d10', '18d10'] },
  deadly: { dc: [16, 20], toHit: [9, 12], dice: ['4d10', '10d10', '18d10', '24d10'] },
};

/** The sample traps of the older book as they are printed. */
const PRINTED: Readonly<Partial<Record<SnareKind, SnareForce>>> = {
  roof: { dc: 15, dice: '4d10' },
  net: { dc: 10 },
  statue: { dc: 13, dice: '4d10' },
  spikes: { dc: 13, dice: '2d10', venom: '4d10' },
  darts: { dc: 15, dice: '2d10', toHit: 8 },
  needle: { dc: 15, dice: '2d10' },
  stone: { dc: 15, dice: '10d10' },
  maw: { dc: 18 },
};

/** Those of the newer book, by the levels each is scaled to. */
const SCALED: Readonly<Partial<Record<SnareKind, readonly SnareForce[]>>> = {
  roof: [
    { dc: 13, dice: '2d10' },
    { dc: 15, dice: '4d10' },
    { dc: 17, dice: '10d10' },
    { dc: 19, dice: '18d10' },
  ],
  net: [{ dc: 10 }, { dc: 12 }, { dc: 14 }, { dc: 16 }],
  statue: ['2d10', '4d10', '10d10', '18d10'].map((dice) => ({ dc: 15, dice })),
  spikes: ['2d8', '3d8', '8d8', '13d8'].map((dice) => ({ dc: 0, dice })),
  darts: ['1d6', '2d6', '4d6', '7d6'].map((dice) => ({ dc: 13, dice })),
  needle: [
    { dc: 11, dice: '1d10' },
    { dc: 13, dice: '2d10' },
    { dc: 15, dice: '4d10' },
    { dc: 17, dice: '10d10' },
  ],
  stone: [0, 1, 2, 3].map(() => ({ dc: 15, dice: '10d10' })),
};

/** What gives away a trap that is a sign on the floor, and how that is scraped off once it is known for what it is. */
const SIGN: readonly SnareClue[] = [
  { id: 'sign', by: 'perception', dc: 15 },
  { id: 'sign-weave', by: 'arcana', dc: 15, after: 'sign' },
];
const SCRAPED: SnareStop = { id: 'scrape', after: ['sign-weave'], needs: 'edge' };

/** What a roll to slow a stone that rolls has to come to, and what it adds to its own for whose turn it is. */
export const STONE_DC = 20;
export const STONE_INITIATIVE = 8;
/** How many cells across a stone ten feet through takes up, and how high it stands, in feet. */
export const STONE_SPAN = 2;
export const STONE_HIGH = 10;
/** How far a stone rolls on a turn, and what is taken off that each time it is slowed, in feet. */
export const STONE_FEET = 60;
export const STONE_SLOWED_FEET = 15;

const WIRE: SnareClue = { id: 'wire', by: 'perception', dc: 11 };
const EARLIER_WIRE: SnareClue = { ...WIRE, dc: 10 };
const WEDGED: SnareStop = { id: 'wedge', after: ['plate', 'hatch'], needs: 'spike' };
const LID_HELD: SnareStop = { id: 'wedge', after: ['lid'], needs: 'spike' };
const WIRE_CUT: SnareStop = {
  id: 'cut',
  after: ['wire'],
  check: 'tools',
  dc: 15,
  needs: 'edge',
  slips: true,
};
const PLUGGED: SnareStop = { id: 'plug', after: ['holes'], needs: 'stuffing', where: 'walls' };
const DRAWN: SnareStop = { id: 'draw', after: ['needle'], check: 'tools', dc: 15, slips: true };

const LID_DC = 15;
const CLOTH_DC = 10;
/** How near a statue one has to be to make out the glyph on it. */
const GLYPH_FEET = 5;

const CLUES: Readonly<Record<RulesEdition, Readonly<Partial<Record<SnareKind, readonly SnareClue[]>>>>> = {
  '5.1': {
    roof: [{ id: 'ceiling', by: 'sight', dc: 0 }, EARLIER_WIRE],
    net: [EARLIER_WIRE],
    statue: [
      { id: 'plate', by: 'perception', dc: 15 },
      { id: 'weave', by: 'arcana', dc: 15 },
    ],
    darts: [
      { id: 'holes', by: 'perception', dc: 15 },
      { id: 'plate', by: 'investigation', dc: 15 },
    ],
    needle: [{ id: 'needle', by: 'investigation', dc: 20 }],
    stone: [
      { id: 'hatch', by: 'perception', dc: 15 },
      { id: 'plate', by: 'investigation', dc: 15 },
    ],
    maw: [
      { id: 'face', by: 'sight', dc: 0 },
      { id: 'sphere', by: 'arcana', dc: 20, after: 'face' },
    ],
  },
  '5.2.1': {
    roof: [WIRE],
    net: [WIRE],
    statue: [
      { id: 'glyph', by: 'perception', dc: 10, onSource: GLYPH_FEET, blind: true },
      { id: 'meaning', by: 'arcana', dc: 15, onSource: GLYPH_FEET, after: 'glyph', blind: true },
      { id: 'plate', by: 'perception', dc: 15 },
    ],
    pit: [{ id: 'lid', by: 'investigation', dc: LID_DC }],
    spikes: [{ id: 'lid', by: 'investigation', dc: LID_DC }],
    darts: [
      { id: 'holes', by: 'perception', dc: 15 },
      { id: 'plate', by: 'perception', dc: 15 },
    ],
    needle: [{ id: 'needle', by: 'perception', dc: 15 }],
    stone: [{ id: 'plate', by: 'investigation', dc: 15 }],
    terrors: SIGN,
    rift: SIGN,
  },
};

const STOPS: Readonly<Record<RulesEdition, Readonly<Partial<Record<SnareKind, readonly SnareStop[]>>>>> = {
  '5.1': {
    roof: [WIRE_CUT, { id: 'knock-over', after: ['ceiling', 'wire'], springs: true }],
    net: [WIRE_CUT],
    statue: [WEDGED, { id: 'unweave', after: ['plate', 'weave'], check: 'arcana', dc: 15 }],
    darts: [WEDGED, PLUGGED],
    needle: [{ ...DRAWN, needs: 'tools' }],
    stone: [WEDGED],
  },
  '5.2.1': {
    roof: [{ id: 'cut', after: ['wire'] }],
    net: [{ id: 'cut', after: ['wire'] }],
    statue: [WEDGED, { id: 'deface', after: ['glyph', 'meaning'], needs: 'edge', where: 'source' }],
    pit: [LID_HELD],
    spikes: [LID_HELD],
    darts: [WEDGED, PLUGGED],
    needle: [DRAWN],
    stone: [WEDGED],
    terrors: [SCRAPED],
    rift: [SCRAPED],
  },
};

/** How many times the traps go off that do not go off for ever: once, but for the darts of the newer book. */
const DART_GOES: Readonly<Record<RulesEdition, number>> = { '5.1': 1, '5.2.1': 3 };

/** Whether a trap has let go of a stone that rolls yet. */
export function isRolling(snare: Pick<Snare, 'rolling'>): boolean {
  return snare.rolling !== undefined && snare.rolling.feet > 0;
}

/** What there is to be found of a trap. */
export function cluesOf(edition: RulesEdition, { kind, cover }: Pick<Snare, 'kind' | 'cover'>): readonly SnareClue[] {
  if (edition === '5.1' && (kind === 'pit' || kind === 'spikes')) {
    if (cover === 'cloth') return [{ id: 'cloth', by: 'perception', dc: CLOTH_DC }];
    return [
      { id: 'worn', by: 'perception', dc: LID_DC },
      { id: 'lid', by: 'investigation', dc: LID_DC },
    ];
  }
  return CLUES[edition][kind] ?? [];
}

/** The ways of putting a trap out of action, whatever of it was found. */
export function stopsOf(edition: RulesEdition, { kind, cover }: Pick<Snare, 'kind' | 'cover'>): readonly SnareStop[] {
  if (edition === '5.1' && (kind === 'pit' || kind === 'spikes')) return cover === 'cloth' ? [] : [LID_HELD];
  return STOPS[edition][kind] ?? [];
}

/**
 * How many times a trap goes off: a statue, a mouth, filth and a lid a spring shuts again for ever, and most of them once.
 */
export function goesOf(edition: RulesEdition, { kind, cover }: Pick<Snare, 'kind' | 'cover'>): number {
  if (kind === 'statue' || kind === 'maw' || kind === 'filth') return Infinity;
  if (kind === 'darts') return DART_GOES[edition];
  return edition === '5.1' && cover === 'sprung' && (kind === 'pit' || kind === 'spikes') ? Infinity : 1;
}

/**
 * How hard a trap strikes, for the levels it was set for: by the newer rules as each is scaled to those; and by the older
 * as it is printed, or, set to be of some danger, by the dice the book has that danger do, with its saves and its attacks
 * as near what is printed as that danger has them.
 */
export function forceOf(
  edition: RulesEdition,
  { kind, danger }: Pick<Snare, 'kind' | 'danger'>,
  tier: number
): SnareForce {
  if (edition !== '5.1') return SCALED[kind]?.[tier] ?? { dc: 0 };
  const printed = PRINTED[kind] ?? { dc: 0 };
  if (!danger) return printed;
  const { dc, toHit, dice } = DANGERS[danger];
  const within = (of: number, [least, most]: readonly [number, number]): number => Math.min(most, Math.max(least, of));
  return {
    dc: within(printed.dc, dc),
    ...(printed.dice ? { dice: dice[tier] } : {}),
    ...(printed.venom ? { venom: dice[tier] } : {}),
    ...(printed.toHit === undefined ? {} : { toHit: within(printed.toHit, toHit) }),
  };
}

/** How long a madness lasts: minutes, hours, or till it is cured. */
export const MADNESS_KINDS = ['short', 'long', 'indefinite'] as const;
export type MadnessKind = (typeof MADNESS_KINDS)[number];

/** What a madness of each kind comes to, by the highest face of a hundred it is for. */
export const MADNESS_TABLES = {
  short: [
    [20, 'withdrawn'],
    [30, 'raving'],
    [40, 'terror'],
    [50, 'babbling'],
    [60, 'fury'],
    [70, 'visions'],
    [75, 'pliant'],
    [80, 'craving'],
    [90, 'dazed'],
    [100, 'swoon'],
  ],
  long: [
    [10, 'rites'],
    [20, 'phantoms'],
    [30, 'suspicion'],
    [40, 'loathing'],
    [45, 'delusion'],
    [55, 'charm'],
    [65, 'senses'],
    [75, 'tremors'],
    [85, 'oblivion'],
    [90, 'brittle'],
    [95, 'mute'],
    [100, 'senseless'],
  ],
  indefinite: [
    [15, 'drunken'],
    [25, 'grasping'],
    [30, 'mimicry'],
    [35, 'lying'],
    [45, 'driven'],
    [50, 'listless'],
    [55, 'defiant'],
    [70, 'boastful'],
    [80, 'hunted'],
    [85, 'imagined'],
    [95, 'flippant'],
    [100, 'murderous'],
  ],
} as const satisfies Record<MadnessKind, readonly (readonly [number, string])[]>;

/**
 * What bears on somebody whose mind was frayed by the newer book (see `fray`): it is frightened, incapacitated or
 * stunned for some minutes, or worse at some or all ability checks for tens of hours, or till that is cured.
 */
export const STRESSES = {
  short: ['fright', 'blank', 'stupor'],
  long: ['feeble', 'wary', 'unnerved'],
} as const;
export type Lasting = keyof typeof STRESSES;

export type MadnessId = (typeof MADNESS_TABLES)[MadnessKind][number][1] | (typeof STRESSES)[Lasting][number];

/** All that a madness may come to, and the name what each does goes by. */
export const MADNESSES: readonly MadnessId[] = [
  ...MADNESS_KINDS.flatMap((kind) => MADNESS_TABLES[kind].map(([, id]) => id)),
  ...STRESSES.short,
  ...STRESSES.long,
];
export type MadnessName = `madness-${MadnessId}`;

/** A madness as it lies on somebody. */
export interface Mad {
  readonly kind: MadnessKind;
  readonly of: MadnessId;
  /** What it came of, where magic that ends that ends it too. */
  readonly source?: MadnessSource;
  /** The kind of creature one dreads the sight of (see `dreadIt`). */
  readonly at?: string;
}

/** What a madness may have come of that some magic is against: a curse, or a creature an evil has sent. */
export type MadnessSource = 'curse' | 'evil';

/** The name what a madness does goes by. */
export function madnessNameOf(of: MadnessId): MadnessName {
  return `madness-${of}`;
}

/** All the names what a madness does goes by. */
export const MADNESS_NAMES: readonly MadnessName[] = MADNESSES.map(madnessNameOf);

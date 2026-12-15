/**
 * The face of a block a switch sits on: none for the whole block, `top` for its top, and one of its
 * sides, named as the block itself faces, so that a block turned round takes its switches with it.
 * A square block's sides are `n`, `e`, `s` and `w`; a hex block's are `h0` to `h5`.
 */
export const SQUARE_SWITCH_SIDES = ['n', 'e', 's', 'w'] as const;
export const HEX_SWITCH_SIDES = ['h0', 'h1', 'h2', 'h3', 'h4', 'h5'] as const;

/** The face of the switch on the whole of what it hangs on. */
export const WHOLE_SWITCH_FACE = '';

/** The face on top of a block. */
export const TOP_SWITCH_FACE = 'top';

/** Every face a switch may be put on, the whole thing first. */
export const SWITCH_FACES = [WHOLE_SWITCH_FACE, TOP_SWITCH_FACE, ...SQUARE_SWITCH_SIDES, ...HEX_SWITCH_SIDES] as const;

export type SwitchFace = (typeof SWITCH_FACES)[number];

/**
 * The face a switch sits on, read from what was stored. A face this version does not know is read
 * as the whole thing, which an older version that knows no faces does as well.
 */
export function readSwitchFace(value: unknown): SwitchFace {
  return typeof value === 'string' && (SWITCH_FACES as readonly string[]).includes(value)
    ? (value as SwitchFace)
    : WHOLE_SWITCH_FACE;
}

/** The faces a block on a grid of this kind can have a switch put on, besides the whole of it. */
export function facesOfBlock(hex: boolean): readonly SwitchFace[] {
  return hex ? [TOP_SWITCH_FACE, ...HEX_SWITCH_SIDES] : [TOP_SWITCH_FACE, ...SQUARE_SWITCH_SIDES];
}

import type { SafetySignal } from '@axe/core/event/domain-events';
import type { LineTreatment } from '@axe/domain/safety/safety-line';

/** The mark and the colour something of the safety signal goes by wherever it is shown, to be known at a glance. */
export interface SafetyLook {
  /** The name of the mark in the bundled icon font. */
  readonly icon: string;
  /**
   * The colours drawn from its own, for the ground, the edge and the ink of whatever wears it, to be put on it as its
   * style: as classes, each would be read by every page whether or not its room uses the signal.
   */
  readonly style: Readonly<Record<'--sign-soft' | '--sign-line' | '--sign-ink', string>>;
}

function lookOf(icon: string, colour: string): SafetyLook {
  const mixed = (share: number, into = 'transparent'): string => `color-mix(in srgb, ${colour} ${share}%, ${into})`;
  return {
    icon,
    style: { '--sign-soft': mixed(15), '--sign-line': mixed(40), '--sign-ink': mixed(82, 'var(--ui-text)') },
  };
}

const STOP = '#f0785a';
const LIGHTLY = '#9d8cf5';
const REST = '#4fb9a3';

export const SIGNAL_LOOKS: Readonly<Record<SafetySignal, SafetyLook>> = {
  stop: lookOf('back_hand', STOP),
  soften: lookOf('blur_on', LIGHTLY),
  rest: lookOf('local_cafe', REST),
};

/** How the table stands while it is stopped. */
export const STOPPED_LOOK = lookOf('pause', STOP);

export const TREATMENT_LOOKS: Readonly<Record<LineTreatment, SafetyLook>> = {
  avoid: lookOf('block', STOP),
  veil: lookOf('blur_on', LIGHTLY),
};

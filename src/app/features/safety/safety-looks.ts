import type { SafetySignal } from '@axe/core/event/domain-events';
import type { LineTreatment } from '@axe/domain/safety/safety-line';

/** The mark and the colour something of the safety signal goes by wherever it is shown, to be known at a glance. */
export interface SafetyLook {
  /** The name of the mark in the bundled icon font. */
  readonly icon: string;
  readonly colour: string;
}

const STOP = '#f0785a';
const LIGHTLY = '#9d8cf5';
const REST = '#4fb9a3';

export const SIGNAL_LOOKS: Readonly<Record<SafetySignal, SafetyLook>> = {
  stop: { icon: 'back_hand', colour: STOP },
  soften: { icon: 'blur_on', colour: LIGHTLY },
  rest: { icon: 'local_cafe', colour: REST },
};

/** How the table stands while it is stopped. */
export const STOPPED_LOOK: SafetyLook = { icon: 'pause', colour: STOP };

export const TREATMENT_LOOKS: Readonly<Record<LineTreatment, SafetyLook>> = {
  avoid: { icon: 'block', colour: STOP },
  veil: { icon: 'blur_on', colour: LIGHTLY },
};

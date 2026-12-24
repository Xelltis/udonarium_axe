import type { Handled } from '@axe/domain/rules5e/thieving';

/**
 * The English names of putting a hand to a trap and to a lock, as an action. They stand apart from what is done by
 * them (see `handle`), as the uses of a turn are named with them before anything else is there.
 */
export const HANDLING: Readonly<Record<Handled, string>> = { snare: 'Disarm a Trap', lock: 'Pick a Lock' };

/** The English name of bursting something open by strength, as an action (see `burst`). */
export const BURST = 'Burst Open';

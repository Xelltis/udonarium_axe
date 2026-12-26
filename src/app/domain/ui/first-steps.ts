import { PeerRole } from '@axe/domain/peer/peer-role';

/** The seats the first steps are written for, each by what it comes to do. */
export const FIRST_STEP_SEATS = ['gameMaster', 'player', 'guest'] as const;

export type FirstStepSeat = (typeof FIRST_STEP_SEATS)[number];

/**
 * One of the first things a seat does at a table, as the guide to the features lists it.
 *
 * Its title and what to do are written in the translations under
 * `feature.featureGuide.steps.<seat>.<id>`. Where the thing is reached from a menu or from the dock
 * of things to place, the step names it, and the guide lights it on the screen.
 */
export interface FirstStep {
  readonly id: string;
  /** The menu command that leads to it, by key; null for a step done on the table itself. */
  readonly command: string | null;
  /** The tile of the dock of things to place that leads to it; null for a step that has none. */
  readonly dock: string | null;
}

function step(id: string, way: { command?: string; dock?: string } = {}): FirstStep {
  return { id, command: way.command ?? null, dock: way.dock ?? null };
}

/**
 * The first steps of each seat, in the order they are taken: a handful that gets the seat from an
 * empty screen to playing, and no further. What a step leads to is the same entry the menus and the
 * guide open, so a step never shows a second way to anything.
 */
export const FIRST_STEPS: Readonly<Record<FirstStepSeat, readonly FirstStep[]>> = {
  gameMaster: [
    step('room', { command: 'peerMenu' }),
    step('table', { command: 'tableSetting' }),
    step('pieces', { dock: 'character' }),
    step('music', { command: 'jukebox' }),
    step('turns', { command: 'inventory' }),
  ],
  player: [
    step('name', { command: 'peerMenu' }),
    step('piece', { command: 'importCharacter', dock: 'character' }),
    step('dice', { command: 'chat' }),
    step('move'),
    step('resource'),
  ],
  guest: [step('name', { command: 'peerMenu' }), step('view'), step('talk', { command: 'chat' })],
};

/** The seat whose first steps a role is shown. */
export function firstStepSeatOf(role: PeerRole): FirstStepSeat {
  if (role === PeerRole.GameMaster) return 'gameMaster';
  return role === PeerRole.Player ? 'player' : 'guest';
}

/** What a step is noted as done under, which tells the same id of two seats apart. */
export function firstStepKey(seat: FirstStepSeat, id: string): string {
  return `${seat}:${id}`;
}

/** The steps done another way on a phone, where there is a finger for the mouse and a menu for the dock. */
const STEPS_BY_FINGER: ReadonlySet<string> = new Set([
  firstStepKey('gameMaster', 'pieces'),
  firstStepKey('player', 'piece'),
  firstStepKey('player', 'move'),
  firstStepKey('player', 'resource'),
  firstStepKey('guest', 'view'),
]);

/** The translation key of one of a step's texts: of what to do on a phone, where that is another thing there. */
export function firstStepTextKey(
  seat: FirstStepSeat,
  id: string,
  part: 'title' | 'body',
  onPhone: boolean = false
): string {
  const byFinger = part === 'body' && onPhone && STEPS_BY_FINGER.has(firstStepKey(seat, id));
  return `feature.featureGuide.steps.${seat}.${id}.${part}${byFinger ? 'Touch' : ''}`;
}

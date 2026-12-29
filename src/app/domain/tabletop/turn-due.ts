import { readTurnStart } from '@axe/domain/tabletop/turn-state';

const HOUR_MS = 60 * 60 * 1000;

/** How long a turn may be given to be taken, in hours; none for a turn that takes as long as it does. */
export const TURN_HOURS = [0, 1, 3, 6, 12, 24, 48, 72, 168] as const;

/** Reads how long a turn is given, as nothing where it is not one of the lengths there are. */
export function readTurnHours(value: unknown): number {
  const hours = Number(value);
  return TURN_HOURS.find((one) => one === hours) ?? 0;
}

/** When the turn being taken is to be over, in ms since the epoch; null where it is given no end, or nobody has it. */
export function turnDueAt(turnStart: string, current: string, hours: number): number | null {
  const began = readTurnStart(turnStart);
  if (hours <= 0 || !current || began?.identifier !== current) return null;
  return began.at + hours * HOUR_MS;
}

/** How long is left of a turn or gone past its end, in the largest unit there is one of, at least a minute. */
export interface TurnLeft {
  readonly isOver: boolean;
  readonly unit: 'days' | 'hours' | 'minutes';
  readonly count: number;
}

export function turnLeft(dueAt: number, now: number): TurnLeft {
  const minutes = Math.max(1, Math.round(Math.abs(dueAt - now) / 60_000));
  const isOver = now >= dueAt;
  if (minutes < 60) return { isOver, unit: 'minutes', count: minutes };
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? { isOver, unit: 'hours', count: hours } : { isOver, unit: 'days', count: Math.floor(hours / 24) };
}

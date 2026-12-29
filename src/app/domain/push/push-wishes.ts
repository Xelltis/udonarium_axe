import { AWAY_NOTICE_KINDS, type AwayNoticeKind } from '@axe/domain/ui/away-notice';

/** What somebody may be told of with the page closed: all that a notice may tell of but a line like any other. */
export type PushNoticeKind = Exclude<AwayNoticeKind, 'lines'>;
export const PUSH_KINDS = AWAY_NOTICE_KINDS.filter((kind): kind is PushNoticeKind => kind !== 'lines');

/** How somebody would be told of things with the page closed, beside what they chose to be told of at all. */
export interface PushManner {
  /** The hours of their day nothing is told in, from one to the other; the same twice for none. */
  readonly quietFrom: number;
  readonly quietTo: number;
  /** Whether what was said is told as well, which then stands on a locked screen. */
  readonly showsWords: boolean;
}

export const DEFAULT_PUSH_MANNER: PushManner = { quietFrom: 23, quietTo: 7, showsWords: false };

/** Reads a manner back, each part that cannot be read as it is to begin with. */
export function parsePushManner(stored: string | null): PushManner {
  let held: Partial<Record<keyof PushManner, unknown>> = {};
  try {
    held = (JSON.parse(stored ?? '{}') as typeof held | null) ?? {};
  } catch {
    return DEFAULT_PUSH_MANNER;
  }
  const hour = (value: unknown, usual: number) =>
    typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 24 ? value : usual;
  return {
    quietFrom: hour(held.quietFrom, DEFAULT_PUSH_MANNER.quietFrom),
    quietTo: hour(held.quietTo, DEFAULT_PUSH_MANNER.quietTo),
    showsWords: held.showsWords === true,
  };
}

/** The kinds chosen among those that may be told of with the page closed. */
export function pushKindsOf(chosen: Readonly<Record<AwayNoticeKind, boolean>>): PushNoticeKind[] {
  return PUSH_KINDS.filter((kind) => chosen[kind]);
}

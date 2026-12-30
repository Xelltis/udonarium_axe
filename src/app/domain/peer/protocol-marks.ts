import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** The marks on a cursor that say which protocols its version runs, each as {@link PROTOCOL_VERSIONS} has it. */
export type ProtocolMark =
  | 'zoneProtocol'
  | 'groundProtocol'
  | 'turnProtocol'
  | 'handProtocol'
  | 'floorPictureProtocol'
  | 'playLimitsProtocol'
  | 'doorLockProtocol'
  | 'adventureProtocol'
  | 'partTurnProtocol'
  | 'safetyProtocol'
  | 'handoutProtocol';

/**
 * What this version says for every protocol it runs, in the order the marks are said. The zones are at
 * `2`: `1` keeps them in order without knowing of pieces in a zone by standing in it, nor of any way of
 * standing its tokens but the ring. The adventures are at `2`: `1` knows of no choices made for an adventurer, of
 * nothing asked in the middle of what somebody does, nor of most of what its fighters keep from one fight to the next.
 * The ground is at `2`: `1` shows it raised and sunk, but not where it is levelled, as in terraces and stairs.
 */
export const PROTOCOL_VERSIONS: Readonly<Record<ProtocolMark, string>> = {
  zoneProtocol: '2',
  groundProtocol: '2',
  turnProtocol: '1',
  handProtocol: '1',
  floorPictureProtocol: '1',
  playLimitsProtocol: '1',
  doorLockProtocol: '1',
  adventureProtocol: '2',
  partTurnProtocol: '1',
  safetyProtocol: '1',
  handoutProtocol: '1',
};

/** Every protocol this version runs, in the order the marks are said. */
export const PROTOCOL_MARKS = Object.keys(PROTOCOL_VERSIONS) as readonly ProtocolMark[];

/** Whether a cursor says a protocol as this version runs it. */
export function runsProtocol(cursor: Pick<PeerCursor, ProtocolMark>, mark: ProtocolMark): boolean {
  return cursor[mark] === PROTOCOL_VERSIONS[mark];
}

/**
 * Whether a cursor's version plays engagement zones at all, and so answers for its pieces when a move is
 * stepped into, whichever of the versions that do it is.
 */
export function playsZones(cursor: Pick<PeerCursor, 'zoneProtocol'>): boolean {
  return cursor.zoneProtocol !== '';
}

/** Says every protocol this version runs on a cursor, writing only the marks not said yet. */
export function markProtocols(cursor: Pick<PeerCursor, ProtocolMark>): void {
  for (const mark of PROTOCOL_MARKS) {
    if (!runsProtocol(cursor, mark)) cursor[mark] = PROTOCOL_VERSIONS[mark];
  }
}

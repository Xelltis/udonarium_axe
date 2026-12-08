import { groupReplayChildren, REPLAY_DATA_ALIAS } from '@axe/domain/replay/replay-data-tree';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';
import { replayRosterFaceOf } from '@axe/domain/replay/replay-visibility';

/**
 * A recorded board as what reads it looks things up on it: each object by its identifier, the objects
 * of one kind, and the data elements under each object. What draws a recording and what judges who
 * sees what on it ask a board this way, so that one reading a recording board after board asks after
 * the kinds it wants rather than going over every line said and every sheet held.
 */
export interface ReplayBoard {
  /** Every object on the board. */
  readonly snapshots: readonly ReplayObjectSnapshot[];
  /** The objects of one kind. */
  ofKind(aliasName: string): readonly ReplayObjectSnapshot[];
  /** An object by its identifier, or undefined where the board holds none. */
  get(identifier: string): ReplayObjectSnapshot | undefined;
  /** The data elements grouped under the identifier of their parent (see `groupReplayChildren`). */
  readonly childrenOf: Map<string, ReplayObjectSnapshot[]>;
  /**
   * What stands for the sheet under a thing as it is now: the same for as long as no data element
   * under it changes. What is read from a sheet, as the size of a piece, is kept by it.
   */
  sheetOf(identifier: string): unknown;
  /**
   * What stands for the things of one kind as they are now, with the sheets under them: the same for as
   * long as none of them is made, changed, taken away or has its sheet changed.
   */
  versionOf(aliasName: string): unknown;
  /**
   * What stands for who stands in which party and who is in the room as what, as the roster reads them
   * (`replayPartiesIn`): the same for as long as no character's owner or party, no party's players and no
   * seat's role changes, and none of them is made or taken away. A piece crossing the floor leaves it.
   */
  rosterVersion(): unknown;
}

/** A board of the objects given, each way of looking them up worked out the first time it is asked for. */
export function replayBoardOf(snapshots: readonly ReplayObjectSnapshot[]): ReplayBoard {
  let byIdentifier: Map<string, ReplayObjectSnapshot> | null = null;
  let byKind: Map<string, ReplayObjectSnapshot[]> | null = null;
  let childrenOf: Map<string, ReplayObjectSnapshot[]> | null = null;
  const board: ReplayBoard = {
    snapshots,
    ofKind: (aliasName) => {
      byKind ??= groupByKind(snapshots);
      return byKind.get(aliasName) ?? NONE;
    },
    get: (identifier) => (byIdentifier ??= new Map(snapshots.map((one) => [one.identifier, one]))).get(identifier),
    get childrenOf() {
      childrenOf ??= groupReplayChildren(snapshots);
      return childrenOf;
    },
    sheetOf: () => board.childrenOf,
    versionOf: () => board,
    rosterVersion: () => board,
  };
  return board;
}

const NONE: readonly ReplayObjectSnapshot[] = [];

function groupByKind(snapshots: readonly ReplayObjectSnapshot[]): Map<string, ReplayObjectSnapshot[]> {
  const byKind = new Map<string, ReplayObjectSnapshot[]>();
  for (const snapshot of snapshots) {
    const kind = byKind.get(snapshot.aliasName);
    if (kind) kind.push(snapshot);
    else byKind.set(snapshot.aliasName, [snapshot]);
  }
  return byKind;
}

/**
 * A board played forward event by event, as a recording read back holds it: the objects themselves are
 * the map events are played onto, and what is looked up by kind and by parent is kept up as they are
 * played ({@link LiveReplayBoard.played}), so that asking after a kind costs as much as the kind holds,
 * and a change to one sheet leaves what was read from every other sheet as it was.
 */
export class LiveReplayBoard implements ReplayBoard {
  private readonly kinds = new Map<string, Map<string, ReplayObjectSnapshot>>();
  private readonly listed = new Map<string, readonly ReplayObjectSnapshot[]>();
  private readonly kindOf = new Map<string, string>();
  private readonly dataParent = new Map<string, string>();
  private readonly sheets = new Map<string, number>();
  private readonly versions = new Map<string, number>();
  private roster = 0;
  readonly childrenOf = new Map<string, ReplayObjectSnapshot[]>();

  constructor(private readonly objects: ReadonlyMap<string, ReplayObjectSnapshot>) {
    for (const snapshot of objects.values()) this.file(snapshot.identifier);
  }

  get snapshots(): readonly ReplayObjectSnapshot[] {
    return [...this.objects.values()];
  }

  ofKind(aliasName: string): readonly ReplayObjectSnapshot[] {
    let listed = this.listed.get(aliasName);
    if (!listed) {
      listed = [...(this.kinds.get(aliasName)?.values() ?? [])];
      this.listed.set(aliasName, listed);
    }
    return listed;
  }

  get(identifier: string): ReplayObjectSnapshot | undefined {
    return this.objects.get(identifier);
  }

  sheetOf(identifier: string): unknown {
    return this.sheets.get(identifier) ?? 0;
  }

  versionOf(aliasName: string): unknown {
    return this.versions.get(aliasName) ?? 0;
  }

  rosterVersion(): unknown {
    return this.roster;
  }

  /** Takes in the objects an event has just made, changed or taken away. */
  played(identifiers: readonly string[]): void {
    for (const identifier of identifiers) this.file(identifier);
  }

  private file(identifier: string): void {
    const snapshot = this.objects.get(identifier);
    const was = this.kindOf.get(identifier);
    const filed = was === undefined ? undefined : this.kinds.get(was)?.get(identifier);
    if (replayRosterFaceOf(filed) !== replayRosterFaceOf(snapshot)) this.roster++;
    this.fileKind(identifier, snapshot);
    this.fileData(identifier, snapshot);
  }

  private fileKind(identifier: string, snapshot: ReplayObjectSnapshot | undefined): void {
    const was = this.kindOf.get(identifier);
    if (was !== undefined && was !== snapshot?.aliasName) {
      this.kinds.get(was)?.delete(identifier);
      this.listed.delete(was);
      this.bump(was);
    }
    if (!snapshot) {
      this.kindOf.delete(identifier);
      return;
    }
    this.kindOf.set(identifier, snapshot.aliasName);
    let kind = this.kinds.get(snapshot.aliasName);
    if (!kind) {
      kind = new Map();
      this.kinds.set(snapshot.aliasName, kind);
    }
    kind.set(identifier, snapshot);
    this.listed.delete(snapshot.aliasName);
    this.bump(snapshot.aliasName);
  }

  private bump(aliasName: string): void {
    this.versions.set(aliasName, (this.versions.get(aliasName) ?? 0) + 1);
  }

  private fileData(identifier: string, snapshot: ReplayObjectSnapshot | undefined): void {
    const was = this.dataParent.get(identifier);
    const parent = snapshot?.aliasName === REPLAY_DATA_ALIAS ? String(snapshot.syncData['parentIdentifier'] ?? '') : '';
    if (was !== undefined) {
      this.touchSheet(was);
      if (was !== parent) {
        const siblings = this.childrenOf.get(was) ?? [];
        const at = siblings.findIndex((one) => one.identifier === identifier);
        if (at >= 0) siblings.splice(at, 1);
        if (siblings.length < 1) this.childrenOf.delete(was);
        this.dataParent.delete(identifier);
      }
    }
    if (!snapshot || parent.length < 1) return;
    const siblings = this.childrenOf.get(parent);
    const at = was === parent && siblings ? siblings.findIndex((one) => one.identifier === identifier) : -1;
    if (at >= 0) siblings![at] = snapshot;
    else if (siblings) siblings.push(snapshot);
    else this.childrenOf.set(parent, [snapshot]);
    this.dataParent.set(identifier, parent);
    this.touchSheet(parent);
  }

  /** Marks the sheet a data element hangs in as changed, at the thing that holds the sheet. */
  private touchSheet(parent: string): void {
    let at = parent;
    for (let depth = 0; depth < 64; depth++) {
      const above = this.dataParent.get(at);
      if (above === undefined) break;
      at = above;
    }
    this.sheets.set(at, (this.sheets.get(at) ?? 0) + 1);
    const kind = this.kindOf.get(at);
    if (kind !== undefined) this.bump(kind);
  }
}

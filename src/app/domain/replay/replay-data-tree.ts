import { syncValueOf } from '@axe/domain/replay/replay-diff';
import type { ReplayObjectSnapshot } from '@axe/domain/replay/replay-keyframe';

export const REPLAY_DATA_ALIAS = 'data';

/** The recorded data elements grouped under the identifier of their parent, for walking a piece's data tree. */
export function groupReplayChildren(snapshots: readonly ReplayObjectSnapshot[]): Map<string, ReplayObjectSnapshot[]> {
  const childrenOf = new Map<string, ReplayObjectSnapshot[]>();
  for (const snapshot of snapshots) {
    if (snapshot.aliasName !== REPLAY_DATA_ALIAS) continue;
    const parent = String(snapshot.syncData['parentIdentifier'] ?? '');
    if (parent.length < 1) continue;
    const siblings = childrenOf.get(parent);
    if (siblings) siblings.push(snapshot);
    else childrenOf.set(parent, [snapshot]);
  }
  return childrenOf;
}

/**
 * The value of the data element reached by following names down from an object, such as
 * `common` then `name`.
 *
 * Each name is looked for at any depth below the element before it, nearest first. Empty when
 * any step of the path is missing.
 */
export function replayValueOfNamed(
  childrenOf: Map<string, ReplayObjectSnapshot[]>,
  rootIdentifier: string,
  path: readonly string[]
): string {
  const element = replayElementOfNamed(childrenOf, rootIdentifier, path);
  return element ? String(element.syncData['value'] ?? '') : '';
}

/** The data element itself that `replayValueOfNamed` reads the value of. Null when any step is missing. */
export function replayElementOfNamed(
  childrenOf: Map<string, ReplayObjectSnapshot[]>,
  rootIdentifier: string,
  path: readonly string[]
): ReplayObjectSnapshot | null {
  let scope: ReplayObjectSnapshot | null = findDescendant(childrenOf, rootIdentifier, path[0]);
  for (const name of path.slice(1)) {
    if (!scope) return null;
    scope = findDescendant(childrenOf, scope.identifier, name);
  }
  return scope;
}

/** A recorded data element read as the element it copies, its children in the order the sheet keeps them. */
export interface ReplayDataElement {
  readonly name: string;
  readonly type: string;
  readonly value: unknown;
  readonly currentValue: unknown;
  readonly children: readonly ReplayDataElement[];
}

/**
 * A recorded data element as the element it copies, for what reads a sheet the way the room does,
 * such as the picture a piece shows. Its children are read the first time they are asked for.
 */
export function replayDataElementOf(
  childrenOf: Map<string, ReplayObjectSnapshot[]>,
  snapshot: ReplayObjectSnapshot
): ReplayDataElement {
  let children: ReplayDataElement[] | null = null;
  return {
    name: String(syncValueOf(snapshot.syncData, 'name') ?? ''),
    type: String(syncValueOf(snapshot.syncData, 'type') ?? ''),
    value: syncValueOf(snapshot.syncData, 'value'),
    currentValue: syncValueOf(snapshot.syncData, 'currentValue'),
    get children() {
      children ??= [...(childrenOf.get(snapshot.identifier) ?? [])]
        .sort((a, b) => replayIndexOf(a) - replayIndexOf(b))
        .map((child) => replayDataElementOf(childrenOf, child));
      return children;
    },
  };
}

/** Where a recorded node stands among its siblings, as the room orders a node's children. */
export function replayIndexOf(snapshot: ReplayObjectSnapshot): number {
  return (
    numberOrZero(syncValueOf(snapshot.syncData, 'majorIndex')) +
    numberOrZero(syncValueOf(snapshot.syncData, 'minorIndex'))
  );
}

function numberOrZero(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function findDescendant(
  childrenOf: Map<string, ReplayObjectSnapshot[]>,
  parentIdentifier: string,
  name: string
): ReplayObjectSnapshot | null {
  const queue = [...(childrenOf.get(parentIdentifier) ?? [])];
  while (queue.length > 0) {
    const node = queue.shift()!;
    if (String(syncValueOf(node.syncData, 'name') ?? '') === name) return node;
    queue.push(...(childrenOf.get(node.identifier) ?? []));
  }
  return null;
}

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { Network } from '@axe/core/network/network';
import {
  childrenChanged$,
  markForChanged,
  markForChildrenChanged,
  membershipChanged$,
  objectChanged$,
} from '@axe/core/sync/object-event-extension';
import { ObjectNode } from '@axe/core/sync/object-node';

/** The modules a module imports for what they run, read off its source: its `@axe/` imports, type-only ones left out. */
function runtimeImportsOf(module: string): string[] {
  const source = readFileSync(join(process.cwd(), 'src/app', `${module}.ts`), 'utf8');
  return [...source.matchAll(/^import (?:(?!type )[^;]*? from )?'@axe\/([^']+)';/gms)].map((match) => match[1]);
}

/** Every module a module reaches through what it imports for what it runs. */
function reachedFrom(module: string): Set<string> {
  const reached = new Set<string>();
  const waiting = [module];
  while (waiting.length > 0) {
    for (const next of runtimeImportsOf(waiting.pop()!)) {
      if (reached.has(next)) continue;
      reached.add(next);
      waiting.push(next);
    }
  }
  return reached;
}

/**
 * What a channel told of the nodes given alone, in the order it told it: the channels are the whole
 * app's, and a change another file made may still be waiting to be told when a test listens.
 */
function toldOf<T extends { identifier: string }>(calls: unknown[][], nodes: readonly ObjectNode[]): T[] {
  const mine = new Set(nodes.map((node) => node.identifier));
  return calls.map(([event]) => event as T).filter((event) => mine.has(event.identifier));
}

describe('object-event-extension', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('markForChanged', () => {
    it('fires a change in a batch', async () => {
      const obj = new ObjectNode();
      obj.initialize();

      const callback = vi.fn();
      const sub = objectChanged$.subscribe(callback);

      markForChanged(obj);

      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(toldOf(callback.mock.calls, [obj])).toEqual([expect.objectContaining({ identifier: obj.identifier })]);
      sub();
    });

    it('tells a change this seat made as its own, though the seat’s peer changes before the notice goes out', async () => {
      const obj = new ObjectNode();
      obj.initialize();
      const peer = vi.spyOn(Network, 'peerId', 'get').mockReturnValue('this-seat');
      const callback = vi.fn();
      const sub = objectChanged$.subscribe(callback);

      const other = new ObjectNode();
      markForChanged(obj);
      markForChanged(other, 'another-seat');
      peer.mockReturnValue('???');

      await new Promise((resolve) => setTimeout(resolve, 10));
      const told = toldOf<{ identifier: string; isSendFromSelf: boolean }>(callback.mock.calls, [obj, other]);
      expect(told.map((event) => event.isSendFromSelf)).toEqual([true, false]);
      sub();
    });
  });

  describe('markForChildrenChanged', () => {
    it('fires a children change in a batch', async () => {
      const parent = new ObjectNode();
      parent.initialize();
      const child = new ObjectNode();
      child.initialize();
      parent.appendChild(child);

      const callback = vi.fn();
      const sub = childrenChanged$.subscribe(callback);

      markForChildrenChanged(parent);

      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(toldOf(callback.mock.calls, [parent])).toEqual([
        expect.objectContaining({ identifier: parent.identifier }),
      ]);
      sub();
    });
  });

  describe('membershipChanged$', () => {
    let made: ObjectNode[];

    beforeEach(() => {
      made = [];
    });

    /** A node made and put in the store, under the given parent where one is given. */
    function nodeUnder(parent?: ObjectNode): ObjectNode {
      const node = new ObjectNode();
      node.initialize();
      parent?.appendChild(node);
      made.push(node);
      return node;
    }

    /** The nodes this test made told of a change to their own children over the next batch. */
    async function toldOver(change: () => void): Promise<string[]> {
      const calls: unknown[][] = [];
      const off = membershipChanged$.subscribe((event) => calls.push([event]));
      change();
      await new Promise((resolve) => setTimeout(resolve, 10));
      off();
      return toldOf(calls, made).map(({ identifier }) => identifier);
    }

    it('tells the node a child is put under or taken from, and not the nodes above it', async () => {
      const table = nodeUnder();
      const field = nodeUnder(table);
      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(await toldOver(() => nodeUnder(field))).toEqual([field.identifier]);
      const block = nodeUnder();
      expect(await toldOver(() => table.appendChild(block))).toEqual([table.identifier]);
      expect(await toldOver(() => table.removeChild(block))).toEqual([table.identifier]);
    });

    it('tells nothing of a field written on a child', async () => {
      const table = nodeUnder();
      const block = nodeUnder(table);
      await new Promise((resolve) => setTimeout(resolve, 10));

      expect(await toldOver(() => markForChanged(block))).toEqual([]);
    });
  });

  it('is reached from neither of the classes it hooks, so whichever loads first, it hooks a class already made', () => {
    for (const hooked of ['core/sync/game-object', 'core/sync/object-node']) {
      expect([...reachedFrom(hooked)]).not.toContain('core/sync/object-event-extension');
    }
  });
});

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { ImageStorage } from '@axe/core/storage/image-storage';
import type { GameObject } from '@axe/core/sync/game-object';
import { ObjectFactory } from '@axe/core/sync/object-factory';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { ObjectStore } from '@axe/core/sync/object-store';
import { xml2element } from '@axe/core/util/xml-util';
import { ReloadCheck } from '@axe/domain/peer/reload-check';
import { Room, ROOM_KINDS } from '@axe/domain/peer/room';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The kinds of the room's that stand on a table, and are saved with it. */
const ON_A_TABLE = new Set(['table-mask', 'table-scratch-mask', 'terrain', 'table-ambience', 'floor-picture']);

/** The kinds that are no things of a room by themselves, each with why none of them is ever held twice for a table brought in. */
const NOT_OF_A_ROOM: Readonly<Record<string, readonly string[]>> = {
  'one to a page, under a name of its own': [
    'Alarm',
    'TableSelecter',
    'TurnState',
    'Vote',
    'background-sound',
    'chat-tab-list',
    'chohan-table',
    'config',
    'cut-in-launcher',
    'dice-bot',
    'jukebox',
    'reload-check',
    'room-bar',
    'sicbo-table',
    'sound-effect',
    'status-ailment-catalog',
    'summary-setting',
    'vn-stage',
  ],
  'the seat’s, not the table’s': ['PeerCursor', 'hotbar', 'hotbar-slot'],
  'named by the file it is about, so one to a file': [
    'asset-owner',
    'asset-removal',
    'audio-tag',
    'image-tag',
    'image-tag-lock',
    'model-tag',
  ],
  'part of a thing, which goes with it': [
    'TabletopObject',
    'board-stash',
    'board-switch',
    'buff-palette',
    'chat',
    'chat-palette',
    'cut-in-layer',
    'cut-in-scene',
    'data',
    'dice-table-palette',
    'engagement-zone',
    'fog-memory',
    'ground-chunk',
    'ground-field',
    'markdown',
    'move-block-map',
    'node',
    'schedule-answer',
    'sub-palette',
    'table-background-layer',
    'table-move-cost',
    'table-trigger',
    'white-board',
  ],
  'left behind with the table beside the things of the room': ['chat-tab', 'playlist'],
  'only wraps what a file holds': [
    'asset-owner-list',
    'audio-tag-list',
    'effect-preset-set',
    'hotbar-set',
    'image-link-list',
    'image-tag-list',
    'image-tag-lock-list',
    'model-tag-list',
    'playlist-list',
    'room',
  ],
};

/** Every kind of object the app makes, by the name it goes by, as its class says it: in words, or by a constant that holds them. */
function kindsMade(): string[] {
  const filesUnder = (folder: string): string[] =>
    readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
      const path = join(folder, entry.name);
      if (entry.isDirectory()) return filesUnder(path);
      return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [readFileSync(path, 'utf8')] : [];
    });
  const code = ['domain', 'core'].flatMap((layer) => filesUnder(join(process.cwd(), 'src/app', layer))).join('\n');
  return [...code.matchAll(/^@SyncObject\((?:'([^']+)'|(\w+))\)/gm)]
    .map(([, name, constant]) => name ?? new RegExp(`const ${constant} = '([^']+)'`).exec(code)?.[1] ?? constant)
    .sort();
}

describe('the kinds of thing a room holds', () => {
  it('have every kind of object either among them or told why it is none', () => {
    const told = [...ROOM_KINDS.map((kind) => kind.aliasName), ...Object.values(NOT_OF_A_ROOM).flat()];
    expect(kindsMade()).toEqual(told.sort());
    expect(new Set(told).size).toBe(told.length);
  });

  describe('read in from one save twice', () => {
    beforeEach(() => {
      const check = new ReloadCheck('ReloadCheck');
      check.initialize();
      check.agreeInAdvance();
      vi.spyOn(ImageStorage.instance, 'add').mockImplementation((image) => image as never);
    });

    afterEach(() => vi.restoreAllMocks());

    const made = (aliasName: string) => {
      const object = ObjectFactory.instance.create(aliasName) as GameObject;
      const { createDataElements } = object as unknown as { createDataElements?: () => void };
      createDataElements?.call(object);
      ObjectStore.instance.add(object);
      return object;
    };

    const counted = () =>
      Object.fromEntries(
        ROOM_KINDS.map((kind) => [kind.aliasName, ObjectStore.instance.getObjects(kind.aliasName).length])
      );

    it('stand there as many as there were, whatever their kind', () => {
      const table = made('game-table') as GameTable;
      for (const { aliasName } of ROOM_KINDS) {
        if (aliasName === 'game-table') continue;
        const thing = made(aliasName);
        if (ON_A_TABLE.has(aliasName)) table.appendChild(thing as ObjectNode);
      }
      // The page the tests run in reads no name with a dot in it, as those of a field of several parts are.
      const saved = ObjectSerializer.instance.toXml(new Room()).replace(/ [\w-]+\.[\w.-]+="[^"]*"/g, '');
      const xml = xml2element(saved)!;

      const read = () => {
        new Room().parseInnerXml(xml);
        return counted();
      };
      const once = read();
      expect(read()).toEqual(once);
      for (const kind of ['card', 'card-stack', 'character', 'dice-symbol', 'coin', 'text-note', 'terrain', 'range']) {
        expect(once[kind], kind).toBe(1);
      }
    });
  });
});

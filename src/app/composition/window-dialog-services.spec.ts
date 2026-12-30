import { readdirSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';

import { Injector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { CONFIRM_DIALOG_LOADER } from '@axe/application/ui/overlay-components';
import { injectorHoldingDialogs } from '@axe/application/ui/window-dialogs';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DataElement } from '@axe/domain/data/data-element';
import { TableBuilderLauncher } from '@axe/features/data-element/table-builder/table-builder-launcher.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const APP_ROOT = 'src/app/';

/** What opens dialogs and asks questions for whatever asks it from inside a window, made anew by every window. */
const MADE_BY_EACH_WINDOW = ['application/ui/confirm.service.ts'];

/**
 * What opens dialogs for a component that offers it, provided by each such component rather than once
 * for the app, so that it opens them through the dialogs of the window the component stands in.
 */
const PROVIDED_BY_EACH_USER: Record<string, string> = {
  'features/data-element/table-builder/table-builder-launcher.service.ts': 'TableBuilderLauncher',
};

/**
 * The rest of what opens dialogs or asks questions and is no part of a window, each with why a dialog it
 * opens never writes into what a window shows: one it opens about a thing goes as that thing goes out of
 * this seat's sight instead (`whileInSight`), and the rest are about nothing a window shows.
 */
const MADE_ONCE: Record<string, string> = {
  'application/file/asset-removal.service.ts': 'asks before pictures and sounds are taken out of the room',
  'application/file/start-room.service.ts': 'asks before the start room is brought in',
  'application/tabletop/history/table-history-engine.ts': 'reads only whether a dialog is up',
  'application/turn/turn-order.service.ts': 'asks before a round goes on with pieces yet to act',
  'application/ui/reload-notice.service.ts': 'asks before the page is loaded again',
  'features/agent-tools/agent-file-tools.service.ts': 'asks before a room an AI asked for is loaded',
  'features/card/card-deal.service.ts': 'asks about the deck it deals from, going as the deck does',
  'features/ccfolia-room-import/ccfolia-room-import-event-handler.service.ts': 'asks before a room is brought in',
  'features/character/game-character/game-character-menu.service.ts':
    'asks about the piece it resets, going as the piece does',
  'features/chat/system-avatar-menu.service.ts': 'changes the picture of the voice of the system',
  'features/feature-guide/feature-guide-event-handler.service.ts': 'reads only whether a dialog is up',
  'features/file/files-loading/files-loading-event-handler.service.ts': 'reads only whether a dialog is up',
  'features/handout/sealed-handouts.service.ts': 'shows a reader the role they were handed, which goes with its reader',
  'features/keyboard/tabletop-shortcut-event-handler.service.ts': 'reads only whether a dialog is up',
  'features/lobby/leave-room.ts': 'asks before the room is left',
  'features/lobby/room-deletion.service.ts': 'asks before a room is deleted',
  'features/lobby/room-making.service.ts': 'asks what room to make, about none there is yet',
  'features/lobby/table-entry.service.ts': 'asks before a room is entered',
  'features/lobby/withheld-entry.ts': 'asks before a room is entered',
  'features/map-editor/editor/texture-intake.service.ts': 'cuts a picture to a texture, made into a new one',
  'features/menu/menu-command.service.ts': 'asks before what the menu does to the whole room',
  'features/map-import/map-import.service.ts': 'asks what of a map is wanted before there is a table of it',
  'features/room-settings/browser-data-wipe.service.ts': "asks before the browser's own data is wiped",
  'features/room-settings/room-settings-access.service.ts': 'fits the table to the size of the screen',
  'features/scenario-pack/room-way-in.service.ts': 'asks before a saved room is brought in',
  'features/shelf/shelf-hands.service.ts': "asks before a thing takes the place of one on the browser's own shelf",
  'features/tabletop/board-switch/switch-choice.service.ts':
    "puts a switch's question to the presser, whose answer goes only to what the switch does",
  'features/tabletop/board-switch/switch-handout.service.ts':
    "shows a switch's note to the presser, which holds nothing a window shows",
  'features/tabletop/create-menu/create-object-menu.service.ts': 'asks what to make, about nothing made yet',
  'features/tabletop/floor-picture/floor-picture-picker.service.ts':
    'asks about the laid picture it changes, going as the picture does, and about nothing for a new one',
  'features/visual-novel/visual-novel-scene.service.ts': 'changes the picture behind the scene',
  'ui/components/image-editor/image-edit-queue.service.ts': 'reads only whether a dialog is up',
};

function sourcesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = posix.join(dir, entry.name);
    if (entry.isDirectory()) return sourcesUnder(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [path] : [];
  });
}

describe('what opens dialogs for what a window shows', () => {
  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    vi.restoreAllMocks();
  });

  it('is made anew by every window or said to be about nothing a window shows, wherever it opens dialogs outside one', () => {
    const opening = sourcesUnder(APP_ROOT)
      .map((path) => ({ path: path.slice(APP_ROOT.length), text: readFileSync(path, 'utf8') }))
      .filter(({ text }) => !text.includes('@Component(') && /inject\((?:ModalService|ConfirmService)\)/.test(text))
      .map(({ path }) => path)
      .sort();

    expect(opening).toEqual(
      [...MADE_BY_EACH_WINDOW, ...Object.keys(PROVIDED_BY_EACH_USER), ...Object.keys(MADE_ONCE)].sort()
    );
  });

  it('is provided by each component that offers it, where it opens dialogs for that component alone', () => {
    const sources = sourcesUnder(APP_ROOT).map((path) => ({ path, text: readFileSync(path, 'utf8') }));
    for (const [file, name] of Object.entries(PROVIDED_BY_EACH_USER)) {
      expect(readFileSync(APP_ROOT + file, 'utf8')).toMatch(
        new RegExp(`@Injectable\\(\\)\\s*(?:/\\*[\\s\\S]*?\\*/\\s*)?export class ${name}\\b`)
      );
      const users = sources.filter(({ path, text }) => !path.endsWith(file) && new RegExp(`\\b${name}\\b`).test(text));
      expect(users.length).toBeGreaterThan(0);
      for (const { path, text } of users) {
        expect(text, path).toContain('@Component(');
        expect(text, path).toMatch(new RegExp(`providers: \\[[^\\]]*\\b${name}\\b`));
      }
    }
  });

  it('opens the questions and the table builder of a window through the dialogs of that window, going as it goes', async () => {
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: CONFIRM_DIALOG_LOADER, useValue: () => Promise.resolve(class {}) }],
    });
    const root = TestBed.inject(ModalService);
    const opened: AbortSignal[] = [];
    const heldUp = (_one: unknown, _option: unknown, _layer: unknown, signal?: AbortSignal) => {
      if (signal) opened.push(signal);
      return new Promise<never>(() => undefined);
    };
    vi.spyOn(root, 'open').mockImplementation(heldUp);
    vi.spyOn(root, 'openLazy').mockImplementation(heldUp);
    const ended = new AbortController();
    const inWindow = injectorHoldingDialogs(TestBed.inject(Injector), ended.signal);
    const sheet = Injector.create({
      providers: [{ provide: TableBuilderLauncher, useClass: TableBuilderLauncher, deps: [] }],
      parent: inWindow,
    });

    expect(inWindow.get(ConfirmService)).not.toBe(TestBed.inject(ConfirmService));
    void inWindow.get(ConfirmService).ask('この画像を外しますか？');
    void sheet.get(TableBuilderLauncher).buildTable(DataElement.create('表', '', {}));
    await Promise.resolve();
    expect(opened.map((signal) => signal.aborted)).toEqual([false, false]);

    ended.abort();

    expect(opened.map((signal) => signal.aborted)).toEqual([true, true]);
  });
});

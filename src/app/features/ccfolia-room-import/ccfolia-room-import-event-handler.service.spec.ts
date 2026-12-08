import { TestBed } from '@angular/core/testing';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { emitCcfoliaRoomDropped } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CcfoliaRoomImportService } from '@axe/features/ccfolia-room-import/ccfolia-room-import.service';
import { CcfoliaRoomImportEventHandlerService } from '@axe/features/ccfolia-room-import/ccfolia-room-import-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const SUMMARY = {
  tableName: 'ココフォリアのルーム',
  tableCount: 1,
  sceneCount: 0,
  panelCount: 2,
  pieceCount: 1,
  hiddenPanelCount: 0,
  missingImageCount: 0,
  skipped: { panels: 0, decks: 1, effects: 0 },
};

describe('CcfoliaRoomImportEventHandlerService', () => {
  let chatStub: { sendSystemNotice: ReturnType<typeof vi.fn> };
  let importAsync: ReturnType<typeof vi.fn>;
  let canEditTabletop: boolean;
  let editsBoard: boolean;
  let makesThings: boolean;

  function setup(): void {
    chatStub = { sendSystemNotice: vi.fn() };
    importAsync = vi.fn().mockResolvedValue({ summary: SUMMARY, error: null });

    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(ChatMessageService, { useValue: chatStub });
    TestBed.overrideProvider(CcfoliaRoomImportService, { useValue: { importAsync } });
    TestBed.overrideProvider(RolePermissionService, {
      useValue: {
        canEditTabletop() {
          return canEditTabletop;
        },
        canEditBoard() {
          return editsBoard;
        },
        canMake(making: string) {
          return making !== 'thing' || makesThings;
        },
      },
    });
    TestBed.inject(CcfoliaRoomImportEventHandlerService);
  }

  beforeEach(() => {
    canEditTabletop = true;
    editsBoard = true;
    makesThings = true;
  });

  afterEach(() => {
    const allObjects = ObjectStore.instance.getObjects();
    allObjects.forEach((object) => ObjectStore.instance.delete(object, false));
    ObjectStore.instance.clearDeleteHistory();
  });

  it('reports what came in and what did not', async () => {
    setup();

    emitCcfoliaRoomDropped({ entries: {} });
    await vi.waitFor(() => expect(chatStub.sendSystemNotice).toHaveBeenCalled());

    const messages = chatStub.sendSystemNotice.mock.calls.map((call) => call[1] as string);
    expect(importAsync).toHaveBeenCalledOnce();
    expect(messages).toHaveLength(3);
    expect(messages[0]).toContain('feature.tabletop.ccfoliaImport.imported');
    expect(messages[1]).toContain('feature.tabletop.ccfoliaImport.skippedDecks');
    expect(messages[2]).toContain('feature.tabletop.ccfoliaImport.bgmNotice');
  });

  it('asks a room of several scenes how they come across, scenes on one table on a yes and tables otherwise', async () => {
    setup();
    const ask = vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);

    emitCcfoliaRoomDropped({ entries: {} });
    await vi.waitFor(() => expect(importAsync).toHaveBeenCalled());
    const chooseShape = importAsync.mock.calls[0][1] as (count: number) => Promise<string>;

    expect(await chooseShape(3)).toBe('scenes');
    expect(ask).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('3') }));
    ask.mockResolvedValue(false);
    expect(await chooseShape(3)).toBe('tables');
  });

  it('imports nothing without permission to edit', async () => {
    canEditTabletop = false;
    setup();

    emitCcfoliaRoomDropped({ entries: {} });
    await vi.waitFor(() => expect(chatStub.sendSystemNotice).toHaveBeenCalled());

    expect(importAsync).not.toHaveBeenCalled();
    expect(chatStub.sendSystemNotice.mock.calls[0][1]).toContain('feature.tabletop.ccfoliaImport.errors.denied');
  });

  it.each([
    ['the board is kept to the game master', () => (editsBoard = false)],
    ['players make nothing', () => (makesThings = false)],
  ])('imports nothing for a player where %s, and tells the seat alone', async (_name, limit) => {
    limit();
    setup();
    const show = vi.spyOn(TestBed.inject(SnackbarService), 'show');

    emitCcfoliaRoomDropped({ entries: {} });
    await vi.waitFor(() => expect(show).toHaveBeenCalled());

    expect(importAsync).not.toHaveBeenCalled();
    expect(chatStub.sendSystemNotice).not.toHaveBeenCalled();
    expect(show.mock.calls[0][0]).toBe(TestBed.inject(TRANSLATE_FN)('feature.roomSettings.roomKeptFromPlayers'));
  });

  it('reports the error alone when it cannot read the file', async () => {
    setup();
    importAsync.mockResolvedValue({ summary: null, error: 'unrecognized' });

    emitCcfoliaRoomDropped({ entries: {} });
    await vi.waitFor(() => expect(chatStub.sendSystemNotice).toHaveBeenCalled());

    expect(chatStub.sendSystemNotice).toHaveBeenCalledOnce();
    expect(chatStub.sendSystemNotice.mock.calls[0][1]).toContain('feature.tabletop.ccfoliaImport.errors.unrecognized');
  });
});

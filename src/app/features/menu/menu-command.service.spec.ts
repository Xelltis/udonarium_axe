import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChohanService } from '@axe/application/chohan/chohan.service';
import { RoomFilesService } from '@axe/application/file/room-files.service';
import { StartRoomService } from '@axe/application/file/start-room.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { SeatViewService } from '@axe/application/tabletop/seat-view.service';
import { ButtonGuideService } from '@axe/application/ui/button-guide.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { DenseLayoutService } from '@axe/application/ui/dense-layout.service';
import { MenuRecentService } from '@axe/application/ui/menu-recent.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { TurnFocusPreferenceService } from '@axe/application/ui/turn-focus-preference.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CHOHAN_TABLE_IDENTIFIER, ChohanTable } from '@axe/domain/chohan/chohan-table';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FirstPersonSeat } from '@axe/domain/tabletop/first-person/first-person-seats';
import { defaultMenuLayout } from '@axe/domain/ui/builtin-menu-layouts';
import { isMenuCommandOffered, MenuCommand, menuCommandOf } from '@axe/domain/ui/menu-command';
import { menuItemsOf, type MenuLayout } from '@axe/domain/ui/menu-layout';
import { MenuCommandService, MenuGroupView } from '@axe/features/menu/menu-command.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('MenuCommandService', () => {
  let commands: MenuCommandService;

  function commandOf(key: string): MenuCommand {
    const command = menuCommandOf(key);
    expect(command).toBeTruthy();
    return command!;
  }

  function seatAs(role: PeerRole): void {
    const cursor = PeerCursor.createMyCursor();
    cursor.role = role;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    commands = TestBed.inject(MenuCommandService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
  });

  describe('the dot on what waits for this seat', () => {
    const WITH_MINIGAMES: MenuLayout = {
      nodes: [
        {
          id: 'gameResources',
          icon: 'backpack',
          items: [
            { id: 'minigames', command: 'minigames' },
            { id: 'chohan', command: 'chohan' },
          ],
        },
      ],
    };

    let table: ChohanTable;

    beforeEach(() => {
      seatAs(PeerRole.Player);
      PeerCursor.myCursor.peerId = 'me-peer';
      table = new ChohanTable(CHOHAN_TABLE_IDENTIFIER);
      table.initialize();
    });

    afterEach(() => {
      for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    });

    function dots(): [boolean, boolean, boolean] {
      const group = commands.viewOf(WITH_MINIGAMES)[0] as MenuGroupView;
      return [group.notice, group.entries[0].notice, group.entries[1].notice];
    }

    it('dots the minigames and chō-han, and the small menu holding them, while a round of chō-han waits on this seat’s bet', () => {
      expect(dots()).toEqual([false, false, false]);
      table.open('r1', 'someone', 1);
      expect(dots()).toEqual([true, true, true]);

      TestBed.inject(ChohanService).bet('cho', 10, { kind: 'points' });
      expect(dots()).toEqual([false, false, false]);
    });

    it('dots nothing for a seat that only watches, nor while the minigames panel is open', () => {
      table.open('r1', 'someone', 1);
      const isStanding = vi.spyOn(TestBed.inject(RoomPanelService), 'isStanding').mockReturnValue(true);
      expect(dots()).toEqual([false, false, false]);
      expect(isStanding).toHaveBeenCalledWith('minigames');

      vi.restoreAllMocks();
      PeerCursor.myCursor.role = PeerRole.Guest;
      expect(dots()).toEqual([false, false, false]);
    });
  });

  describe('the entries of an arrangement', () => {
    const WITH_A_GROUP = {
      nodes: [
        { id: 'chat', command: 'chat' },
        { id: 'table', icon: 'folder', label: '卓', items: [{ id: 'tableSetting', command: 'tableSetting' }] },
      ],
    };

    it('keeps a small menu whole for a menu that can open one', () => {
      seatAs(PeerRole.Player);

      expect(commands.viewOf(WITH_A_GROUP).map((node) => node.id)).toEqual(['chat', 'table']);
    });

    it('gives up what a small menu holds to a bar that has nowhere to open one', () => {
      seatAs(PeerRole.Player);

      expect(commands.entriesOf(WITH_A_GROUP).map((entry) => entry.command.key)).toEqual(['chat', 'tableSetting']);
    });

    it('draws no chat tool carried into a menu, which is pressed on a line and does nothing there', () => {
      seatAs(PeerRole.Player);
      const carried = {
        nodes: [
          { id: 'reply', command: 'chat:reply' },
          { id: 'chat', command: 'chat' },
        ],
      };

      expect(commands.entriesOf(carried).map((entry) => entry.command.key)).toEqual(['chat']);
      expect(commands.run(menuCommandOf('chat:reply')!)).toBe('unavailable');
    });
  });

  describe('what it will do', () => {
    it('opens a panel for a command anybody may have', () => {
      seatAs(PeerRole.Player);
      const open = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => {});

      expect(commands.run(commandOf('chat'))).toBe('done');
      expect(open).toHaveBeenCalledWith('chatWindow');
    });

    it('switches a widget on and off', () => {
      seatAs(PeerRole.Player);
      const widgets = TestBed.inject(WidgetVisibilityService);
      const before = widgets.clock();

      expect(commands.run(commandOf('widgetClock'))).toBe('done');

      expect(widgets.clock()).toBe(!before);
    });

    it('notes what it did as used last, whoever asked, and not a setting pressed through its choices', () => {
      seatAs(PeerRole.GameMaster);
      localStorage.removeItem(STORAGE_KEYS.menuRecent);
      const recent = TestBed.inject(MenuRecentService);
      const before = recent.keys().length;
      vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => {});

      commands.run(commandOf('chat'));
      commands.run(commandOf('darkness'));
      commands.run(commandOf('widgetClock'));
      commands.run(commandOf('theme'));
      commands.run(commandOf('persona'));

      expect(recent.keys().slice(0, recent.keys().length - before)).toEqual(['darkness', 'chat']);
      commands.run(commandOf('darkness'));
      commands.run(commandOf('widgetClock'));
      localStorage.removeItem(STORAGE_KEYS.menuRecent);
    });

    it('notes nothing for what it would not do', () => {
      seatAs(PeerRole.Player);
      const recent = TestBed.inject(MenuRecentService);
      const before = [...recent.keys()];

      expect(commands.run(commandOf('mapEditor'))).toBe('notOffered');

      expect(recent.keys()).toEqual(before);
    });

    it('leaves what draws itself to whoever draws it', () => {
      seatAs(PeerRole.GameMaster);

      expect(commands.run(commandOf('persona'))).toBe('drawsItself');
    });

    it('saves the room, whatever screen it is pressed on', () => {
      seatAs(PeerRole.Player);
      const save = vi.spyOn(TestBed.inject(RoomFilesService), 'save').mockResolvedValue();

      expect(commands.run(commandOf('save'))).toBe('done');
      expect(save).toHaveBeenCalledOnce();
    });

    it('cannot be pressed to save again while a save runs', () => {
      seatAs(PeerRole.Player);
      vi.spyOn(TestBed.inject(RoomFilesService), 'isSaving').mockReturnValue(true);

      expect(commands.disabledOf(commandOf('save'))).toBe(true);
    });

    it('says so rather than asking for files when no screen has a picker to offer', () => {
      seatAs(PeerRole.Player);

      expect(commands.run(commandOf('zipLoad'))).toBe('noHost');
    });

    it("asks for files through the screen's picker once it offers one, and not after it takes it back", () => {
      seatAs(PeerRole.Player);
      const open = vi.fn();
      const takeBack = commands.registerFilePicker(open);

      expect(commands.run(commandOf('zipLoad'))).toBe('done');
      expect(open).toHaveBeenCalledOnce();

      takeBack();

      expect(commands.run(commandOf('zipLoad'))).toBe('noHost');
    });

    it('keeps the picker of the screen that arrived when the screen that left takes its own back late', () => {
      seatAs(PeerRole.Player);
      const leaving = vi.fn();
      const arriving = vi.fn();
      const takeBackLeaving = commands.registerFilePicker(leaving);
      commands.registerFilePicker(arriving);

      takeBackLeaving();

      expect(commands.run(commandOf('zipLoad'))).toBe('done');
      expect(arriving).toHaveBeenCalledOnce();
      expect(leaving).not.toHaveBeenCalled();
    });

    it('brings out the guide to the buttons for anybody, watchers among them', () => {
      seatAs(PeerRole.Guest);
      const guide = TestBed.inject(ButtonGuideService);

      expect(commands.run(commandOf('buttonGuide'))).toBe('done');
      expect(guide.shown()).toBe(true);

      commands.run(commandOf('buttonGuide'));
      expect(guide.shown()).toBe(true);
    });

    it('puts the guide away once anything else is pressed', () => {
      seatAs(PeerRole.Player);
      vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => {});
      const guide = TestBed.inject(ButtonGuideService);
      guide.show();

      commands.run(commandOf('inventory'));

      expect(guide.shown()).toBe(false);
    });
  });

  describe('asking for one more of a panel', () => {
    it('is offered for a panel that may stand several at a time, but not one a press opens one more of already', () => {
      expect(commands.opensAnother(commandOf('jukebox'))).toBe(true);
      expect(commands.opensAnother(commandOf('chat'))).toBe(false);
      expect(commands.opensAnother(commandOf('inventory'))).toBe(false);
      expect(commands.opensAnother(commandOf('featureGuide'))).toBe(false);
    });
  });

  describe('who it will do it for', () => {
    it("refuses a watcher the master's own command, panel and all", () => {
      seatAs(PeerRole.Guest);
      const open = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => {});

      expect(commands.run(commandOf('mapEditor'))).toBe('notOffered');
      expect(open).not.toHaveBeenCalled();
    });

    it('refuses a player a command the master alone has, however it was asked for', () => {
      seatAs(PeerRole.Player);
      const overlay = TestBed.inject(PieceOverlayPreferenceService);
      const before = overlay.resourceBars();

      // The darkness is the master's; asking for it directly must not go round the drawing.
      expect(commands.run(commandOf('darkness'))).toBe('notOffered');
      expect(overlay.resourceBars()).toBe(before);
    });

    it('offers a watcher what harms nothing', () => {
      seatAs(PeerRole.Guest);

      expect(commands.offers(commandOf('chat'))).toBe(true);
      expect(commands.offers(commandOf('zipLoad'))).toBe(false);
    });
  });

  describe('the first-person view from the drawer', () => {
    let firstPerson: FirstPersonService;
    let seats: FirstPersonSeat[];
    let showing: boolean;
    let forced: boolean;

    beforeEach(() => {
      seatAs(PeerRole.Player);
      firstPerson = TestBed.inject(FirstPersonService);
      seats = [];
      showing = false;
      forced = false;
      vi.spyOn(firstPerson, 'seats').mockImplementation(() => seats);
      vi.spyOn(firstPerson, 'showing').mockImplementation(() => showing);
      vi.spyOn(firstPerson, 'forced').mockImplementation(() => forced);
    });

    it('sits among the table tools in the drawer', () => {
      const table = commands.viewOf(defaultMenuLayout('fab')).find((node) => node.id === 'table') as MenuGroupView;

      expect(table.entries.map((entry) => entry.command.key)).toContain('firstPersonView');
    });

    it('takes up the view at once from the one piece there is to look out of', () => {
      seats = [{ identifier: 'only', name: 'ひとり' }];
      const enter = vi.spyOn(firstPerson, 'enterSeat').mockImplementation(() => {});
      const command = commandOf('firstPersonView');

      expect(commands.labelKeyOf(command)).toBe('app.fab.firstPersonEnter');
      expect(commands.run(command)).toBe('done');
      expect(enter).toHaveBeenCalledWith('only');
    });

    it('offers the pieces in a menu where there are several, and looks out of the one picked', () => {
      seats = [
        { identifier: 'a', name: 'アル' },
        { identifier: 'b', name: 'ベル' },
      ];
      const enter = vi.spyOn(firstPerson, 'enterSeat').mockImplementation(() => {});
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => {});
      const command = commandOf('firstPersonView');

      expect(commands.labelKeyOf(command)).toBe('app.fab.firstPersonChoose');
      commands.run(command);

      const actions = open.mock.calls[0][1];
      expect(actions.map((action) => action.name)).toEqual(['アル', 'ベル']);
      actions[1].action!();
      expect(enter).toHaveBeenCalledWith('b');
    });

    it('leaves the view it stands in, named as itself and marked as a tool in use while it does', () => {
      showing = true;
      const exit = vi.spyOn(firstPerson, 'exitSeat').mockImplementation(() => {});
      const command = commandOf('firstPersonView');

      expect(commands.labelKeyOf(command)).toBe('app.fab.firstPersonEnter');
      expect(commands.litOf(command)).toBe(true);
      expect(commands.markOnOf(command)).toBe(true);
      commands.run(command);
      expect(exit).toHaveBeenCalled();
    });

    it('cannot be pressed with no piece to look out of, nor while the master shares a view', () => {
      const command = commandOf('firstPersonView');
      expect(commands.disabledOf(command)).toBe(true);
      expect(commands.labelKeyOf(command)).toBe('app.fab.firstPersonNoSeat');

      seats = [{ identifier: 'only', name: 'ひとり' }];
      showing = true;
      forced = true;
      const exit = vi.spyOn(firstPerson, 'exitSeat').mockImplementation(() => {});
      expect(commands.disabledOf(command)).toBe(true);
      expect(commands.labelKeyOf(command)).toBe('app.fab.firstPersonShared');
      commands.run(command);
      expect(exit).not.toHaveBeenCalled();
    });

    it('is offered to the master and the players, not to those watching', () => {
      const command = commandOf('firstPersonView');
      seatAs(PeerRole.GameMaster);
      expect(commands.offers(command)).toBe(true);
      seatAs(PeerRole.Guest);
      expect(commands.offers(command)).toBe(false);
    });
  });

  describe('how its button marks what pressing it leaves standing', () => {
    const ONE_OF_EACH = {
      nodes: [
        { id: 'inventory', command: 'inventory' },
        { id: 'buffs', command: 'buffs' },
        { id: 'ruler', command: 'ruler' },
        { id: 'save', command: 'save' },
      ],
    };

    function entryFor(key: string) {
      return commands.entriesOf(ONE_OF_EACH).find((entry) => entry.command.key === key)!;
    }

    beforeEach(() => seatAs(PeerRole.Player));

    it('marks an entry by what it opens, switches, takes in hand or only does', () => {
      expect(commands.entriesOf(ONE_OF_EACH).map((entry) => entry.mark)).toEqual(['panel', 'switch', 'tool', 'none']);
    });

    it('marks a panel as open while one stands by its name, and not before', () => {
      const standing = vi.spyOn(TestBed.inject(RoomPanelService), 'isStanding').mockReturnValue(false);
      expect(entryFor('inventory').markOn).toBe(false);

      standing.mockReturnValue(true);
      expect(entryFor('inventory').markOn).toBe(true);
      expect(standing).toHaveBeenCalledWith('inventory');
    });

    it('marks a switch as standing at the way it says it stands', () => {
      const overlay = TestBed.inject(PieceOverlayPreferenceService);
      const shown = overlay.buffs();

      expect(entryFor('buffs').markOn).toBe(shown);
      commands.run(commandOf('buffs'));
      expect(entryFor('buffs').markOn).toBe(!shown);
    });

    it('marks a tool as in hand while it is held, and says it is in use after its name', () => {
      const ruler = TestBed.inject(RulerService);
      ruler.inHand.set(false);
      expect(entryFor('ruler').markOn).toBe(false);
      expect(commands.entryLabel(entryFor('ruler'))).toBe('物差し');

      ruler.inHand.set(true);
      expect(entryFor('ruler').markOn).toBe(true);
      expect(commands.entryLabel(entryFor('ruler'))).toBe('物差し（使用中）');
      expect(commands.markedLabel(commandOf('ruler'), '物差し')).toBe('物差し（使用中）');
      expect(commands.markedLabel(commandOf('buffs'), 'バフ')).toBe('バフ');
    });

    it('marks nothing on what only does something', () => {
      expect(entryFor('save').markOn).toBe(false);
    });
  });

  describe('how it reads now', () => {
    it('says which way a switch stands', () => {
      seatAs(PeerRole.Player);
      const widgets = TestBed.inject(WidgetVisibilityService);
      const clock = commandOf('widgetClock');

      const before = commands.litOf(clock);
      commands.run(clock);

      expect(commands.litOf(clock)).toBe(!before);
      expect(widgets.clock()).toBe(!before);
    });

    it('has nothing to say about the way a panel stands', () => {
      seatAs(PeerRole.Player);

      expect(commands.litOf(commandOf('chat'))).toBeNull();
    });

    it('names the buffs by whether they are drawn', () => {
      seatAs(PeerRole.Player);
      const overlay = TestBed.inject(PieceOverlayPreferenceService);
      const buffs = commandOf('buffs');
      const shown = overlay.buffs();

      expect(commands.labelKeyOf(buffs)).toBe(shown ? 'app.fab.buffsShown' : 'app.fab.buffsHidden');
      expect(commands.iconOf(buffs)).toBe(shown ? 'auto_fix_high' : 'auto_fix_off');
    });

    it('switches what the characters say over their pieces, and names it by whether it is drawn', () => {
      seatAs(PeerRole.Guest);
      const overlay = TestBed.inject(PieceOverlayPreferenceService);
      const speech = commandOf('speechBubbles');
      const shown = overlay.speech();

      expect(commands.labelKeyOf(speech)).toBe(shown ? 'app.fab.speechShown' : 'app.fab.speechHidden');
      commands.run(speech);
      expect(overlay.speech()).toBe(!shown);
      expect(commands.litOf(speech)).toBe(!shown);
      expect(commands.iconOf(speech)).toBe(shown ? 'speaker_notes_off' : 'chat_bubble');
      commands.run(speech);
    });

    it('switches the names over the pieces, and names it by whether they are drawn', () => {
      seatAs(PeerRole.Guest);
      const overlay = TestBed.inject(PieceOverlayPreferenceService);
      const names = commandOf('nameLabels');
      const shown = overlay.names();

      expect(commands.labelKeyOf(names)).toBe(shown ? 'app.fab.namesShown' : 'app.fab.namesHidden');
      commands.run(names);
      expect(overlay.names()).toBe(!shown);
      expect(commands.litOf(names)).toBe(!shown);
      expect(commands.iconOf(names)).toBe(shown ? 'label_off' : 'label');
      commands.run(names);
    });

    it('switches the master’s marks over what carries a switch, offered to the master alone, among the display settings', () => {
      seatAs(PeerRole.GameMaster);
      const overlay = TestBed.inject(PieceOverlayPreferenceService);
      const marks = commandOf('switchMarks');
      const seat = { editsBoard: true, makes: true, calls: false };

      expect(isMenuCommandOffered(marks, { ...seat, role: PeerRole.GameMaster })).toBe(true);
      expect(isMenuCommandOffered(marks, { ...seat, role: PeerRole.Player })).toBe(false);
      expect(menuItemsOf(defaultMenuLayout('fab')).map((held) => held.command)).toContain('switchMarks');
      expect(commands.labelKeyOf(marks)).toBe('app.fab.switchMarksShown');
      expect(commands.iconOf(marks)).toBe('touch_app');

      commands.run(marks);

      expect(overlay.switchMarks()).toBe(false);
      expect(commands.litOf(marks)).toBe(false);
      expect(commands.labelKeyOf(marks)).toBe('app.fab.switchMarksHidden');
      expect(commands.iconOf(marks)).toBe('do_not_touch');
      commands.run(marks);
      localStorage.removeItem(STORAGE_KEYS.pieceOverlay);
    });

    it('switches whether what is out of sight is drawn faint, offered to the master alone, after the marks among the display settings', () => {
      seatAs(PeerRole.GameMaster);
      const overlay = TestBed.inject(PieceOverlayPreferenceService);
      const faint = commandOf('faintConcealed');
      const seat = { editsBoard: true, makes: true, calls: false };
      const display = defaultMenuLayout('fab').nodes.find((node) => node.id === 'display');
      const listed = menuItemsOf({ nodes: [display!] }).map((held) => held.command);

      expect(isMenuCommandOffered(faint, { ...seat, role: PeerRole.GameMaster })).toBe(true);
      expect(isMenuCommandOffered(faint, { ...seat, role: PeerRole.Player })).toBe(false);
      expect(listed.indexOf('faintConcealed')).toBe(listed.indexOf('switchMarks') + 1);
      expect(commands.labelKeyOf(faint)).toBe('app.fab.faintConcealedShown');
      expect(commands.iconOf(faint)).toBe('visibility');

      commands.run(faint);

      expect(overlay.faintConcealed()).toBe(false);
      expect(commands.litOf(faint)).toBe(false);
      expect(commands.labelKeyOf(faint)).toBe('app.fab.faintConcealedHidden');
      expect(commands.iconOf(faint)).toBe('visibility_off');
      commands.run(faint);
      localStorage.removeItem(STORAGE_KEYS.pieceOverlay);
    });

    it('switches whether the view goes where the game master calls it, for anybody, beside the turn’s, writing it down', () => {
      localStorage.removeItem(STORAGE_KEYS.viewGather);
      seatAs(PeerRole.Guest);
      const preference = TestBed.inject(TurnFocusPreferenceService);
      const gather = commandOf('viewGather');
      const display = defaultMenuLayout('fab').nodes.find((node) => node.id === 'display');

      expect(commands.labelKeyOf(gather)).toBe('feature.turnFocus.gatherOn');
      expect(commands.run(gather)).toBe('done');
      expect(preference.followsGathering()).toBe(false);
      expect(commands.litOf(gather)).toBe(false);
      expect(commands.labelKeyOf(gather)).toBe('feature.turnFocus.gatherOff');
      expect(localStorage.getItem(STORAGE_KEYS.viewGather)).toBe('off');
      commands.run(gather);
      expect(preference.followsGathering()).toBe(true);
      expect(menuItemsOf({ nodes: [display!] }).map((held) => held.command)).toEqual(
        expect.arrayContaining(['turnFocus', 'viewGather'])
      );
      localStorage.removeItem(STORAGE_KEYS.viewGather);
    });

    it('switches each choice of how a table seen from straight above is shown, for anybody, apart from the others', () => {
      seatAs(PeerRole.Guest);
      const seatView = TestBed.inject(SeatViewService);
      const keys = ['topDownNorthUp', 'topDownBare', 'topDownLabelsBelow'] as const;

      expect(keys.map((key) => commands.litOf(commandOf(key)))).toEqual([false, false, false]);
      expect(commands.run(commandOf('topDownBare'))).toBe('done');
      expect(seatView.look()).toEqual({ northUp: false, bare: true, labelsBelow: false });
      expect(keys.map((key) => commands.litOf(commandOf(key)))).toEqual([false, true, false]);

      commands.run(commandOf('topDownNorthUp'));
      commands.run(commandOf('topDownBare'));
      expect(seatView.look()).toEqual({ northUp: true, bare: false, labelsBelow: false });
    });

    it('switches the dense layout for anybody from the display menu, writing it down, and offers it on no small screen', () => {
      localStorage.removeItem(STORAGE_KEYS.denseLayout);
      seatAs(PeerRole.Guest);
      const dense = commandOf('denseLayout');
      const display = defaultMenuLayout('fab').nodes.find((node) => node.id === 'display');

      expect(menuItemsOf({ nodes: [display!] }).map((held) => held.command)).toContain('denseLayout');
      expect(commands.litOf(dense)).toBe(false);
      expect(commands.labelKeyOf(dense)).toBe('app.fab.denseOff');
      expect(commands.run(dense)).toBe('done');
      expect(TestBed.inject(DenseLayoutService).chosen()).toBe(true);
      expect(commands.litOf(dense)).toBe(true);
      expect(commands.labelKeyOf(dense)).toBe('app.fab.denseOn');
      expect(commands.iconOf(dense)).toBe('density_small');
      expect(localStorage.getItem(STORAGE_KEYS.denseLayout)).toBe('1');
      commands.run(dense);
      expect(localStorage.getItem(STORAGE_KEYS.denseLayout)).toBeNull();

      vi.spyOn(TestBed.inject(MobileLayoutService), 'isActive').mockReturnValue(true);
      expect(commands.isAvailable(dense)).toBe(false);
    });

    it('looks at the table each way in one press, for anybody, and wears the way it stands at', () => {
      seatAs(PeerRole.Guest);
      const seen = TestBed.inject(SeatViewService).seen;
      const opens = commandOf('tabletopDisplay');

      for (const [key, view, icon] of [
        ['seatViewFlat', 'flat', 'grid_view'],
        ['seatViewTabletop', 'tabletop', 'tablet'],
        ['seatViewPerspective', 'perspective', 'view_in_ar'],
      ] as const) {
        expect(commands.run(commandOf(key))).toBe('done');
        expect(seen()).toMatchObject({ view, follows: false });
        expect(commands.iconOf(opens)).toBe(icon);
      }
      commands.run(commandOf('seatViewIsometric'));
      expect(seen()).toMatchObject({ view: 'perspective', isometric: true, follows: false });
      expect(commands.iconOf(opens)).toBe('layers');
      commands.run(commandOf('seatViewFollow'));
      expect(seen()).toMatchObject({ isometric: false, follows: true });

      commands.run(commandOf('topDownNorthUp'));
      commands.run(commandOf('seatViewTabletop'));
      commands.run(commandOf('seatViewFollow'));
      expect(TestBed.inject(SeatViewService).whereFlat()).toBe('flat');
      expect(TestBed.inject(SeatViewService).look().northUp).toBe(true);
    });

    it('leaves the choices of how a table seen from straight above is shown off every menu from the start', () => {
      for (const surface of ['fab', 'gmToolbar', 'plToolbar'] as const) {
        const held = menuItemsOf(defaultMenuLayout(surface)).map((item) => item.command);
        expect(held.filter((key) => key.startsWith('topDown') || key.startsWith('seatView'))).toEqual([]);
      }
    });

    it('puts the names switch on both toolbars from the start', () => {
      for (const surface of ['gmToolbar', 'plToolbar'] as const) {
        expect(menuItemsOf(defaultMenuLayout(surface)).map((held) => held.command)).toContain('nameLabels');
      }
    });

    it('writes the language out rather than drawing a mark for it', () => {
      seatAs(PeerRole.Player);

      expect(commands.textOf(commandOf('language'))?.length).toBeGreaterThan(0);
      expect(commands.textOf(commandOf('chat'))).toBeNull();
    });

    it('offers every language by its own name, a guest too, with the one the screen is in marked', () => {
      seatAs(PeerRole.Guest);
      const language = TestBed.inject(LanguageService);
      const choose = vi.spyOn(language, 'setLang').mockResolvedValue();
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => {});

      expect(commands.run(commandOf('language'))).toBe('done');

      const [, actions, , options] = open.mock.calls[0];
      expect(actions.map((action) => action.name)).toEqual([
        '◉ 日本語',
        '○ English',
        '○ 한국어',
        '○ 简体中文',
        '○ 繁體中文',
      ]);
      expect(options?.forGuests).toBe(true);
      actions[4].action!();
      expect(choose).toHaveBeenCalledWith('zh-Hant');
    });

    it('keeps the small-screen switch out of the way on a wide screen', () => {
      seatAs(PeerRole.Player);

      expect(commands.isAvailable(commandOf('useMobileLayout'))).toBe(false);
      expect(commands.isAvailable(commandOf('chat'))).toBe(true);
    });

    it('offers the guide to the buttons only where there are a drawer and toolbars for it to write on', () => {
      seatAs(PeerRole.Player);
      const mobile = TestBed.inject(MobileLayoutService);

      expect(commands.isAvailable(commandOf('buttonGuide'))).toBe(true);

      vi.spyOn(mobile, 'isActive').mockReturnValue(true);
      expect(commands.isAvailable(commandOf('buttonGuide'))).toBe(false);
      expect(commands.run(commandOf('buttonGuide'))).toBe('unavailable');
    });
  });

  describe('the steps back and forward through what was done', () => {
    const STEPS: MenuLayout = {
      nodes: [
        { id: 'undo', command: 'undo' },
        { id: 'redo', command: 'redo' },
      ],
    };
    const next = { undo: signal<string | null>(null), redo: signal<string | null>(null) };
    const history = { nextUndo: next.undo, nextRedo: next.redo, undo: vi.fn(), redo: vi.fn() };

    beforeEach(() => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [...TEST_PROVIDERS, { provide: TableHistoryService, useValue: history }],
      });
      commands = TestBed.inject(MenuCommandService);
      seatAs(PeerRole.Player);
      next.undo.set(null);
      next.redo.set(null);
    });

    it('cannot be pressed with nothing to go back to, and say what the next one is about otherwise', () => {
      const read = () => commands.entriesOf(STEPS).map((entry) => [commands.entryLabel(entry), entry.disabled]);
      expect(read()).toEqual([
        ['元に戻す', true],
        ['やり直す', true],
      ]);

      next.undo.set('「ゴブリン」の移動');
      expect(read()).toEqual([
        ['元に戻す：「ゴブリン」の移動', false],
        ['やり直す', true],
      ]);
    });

    it('go back and forward, offered to whoever plays', () => {
      expect(commands.run(commandOf('undo'))).toBe('done');
      expect(commands.run(commandOf('redo'))).toBe('done');
      expect([history.undo, history.redo].map((step) => step.mock.calls.length)).toEqual([1, 1]);

      seatAs(PeerRole.Guest);
      expect(commands.run(commandOf('undo'))).toBe('notOffered');
    });
  });

  describe('the room this browser starts on', () => {
    it('keeps the room as it stands, and starts on the sample again only once one is kept', async () => {
      const startRoom = TestBed.inject(StartRoomService);
      const keep = vi.spyOn(startRoom, 'keepCurrent').mockResolvedValue(true);
      const forget = vi.spyOn(startRoom, 'forget').mockResolvedValue(true);
      const isKept = vi.spyOn(startRoom, 'isKept').mockReturnValue(false);

      expect(commands.run(commandOf('startRoomKeep'))).toBe('done');
      expect(keep).toHaveBeenCalled();
      expect(commands.disabledOf(commandOf('startRoomForget'))).toBe(true);

      isKept.mockReturnValue(true);
      expect(commands.disabledOf(commandOf('startRoomForget'))).toBe(false);
      commands.run(commandOf('startRoomForget'));
      expect(forget).toHaveBeenCalled();
    });
  });
});

import { TestBed } from '@angular/core/testing';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { FeatureGuideService } from '@axe/application/ui/feature-guide.service';
import { MenuLayoutService } from '@axe/application/ui/menu-layout.service';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FEATURE_CATALOG } from '@axe/domain/ui/feature-catalog';
import { MENU_SURFACES } from '@axe/domain/ui/menu-command';
import { FeatureEntryView, FeatureGuideViewService } from '@axe/features/feature-guide/feature-guide-view.service';
import { MenuCommandService } from '@axe/features/menu/menu-command.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { keepPlayersFromMaking, sitAsPlayerInRoom } from '@axe/testing/play-limits-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('FeatureGuideViewService', () => {
  function seatedAs(role: PeerRole): FeatureGuideViewService {
    PeerCursor.createMyCursor().role = role;
    return TestBed.inject(FeatureGuideViewService);
  }

  function entryOf(view: FeatureGuideViewService, id: string): FeatureEntryView {
    return view.entries().find((held) => held.entry.id === id)!;
  }

  function placeTextsOf(entry: FeatureEntryView): string[] {
    return entry.places.map((place) => place.text);
  }

  function commandsOf(entry: FeatureEntryView): string[] {
    return entry.actions.map((action) => action.command.key);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
  });

  afterEach(() => {
    for (const surface of MENU_SURFACES) TestBed.inject(MenuLayoutService).reset(surface);
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  it('lists the whole catalog to a guest, with what belongs to the master marked as theirs and nothing to press', () => {
    const view = seatedAs(PeerRole.Guest);
    const mapEditor = entryOf(view, 'mapEditor');

    expect(view.entries()).toHaveLength(FEATURE_CATALOG.length);
    expect(mapEditor.offered).toBe(false);
    expect(mapEditor.audienceKey).toBe('feature.featureGuide.audience.gameMaster');
    expect(mapEditor.actions).toEqual([]);
  });

  it('offers the master the commands of an entry, named as the menus name them', () => {
    const mapEditor = entryOf(seatedAs(PeerRole.GameMaster), 'mapEditor');

    expect(mapEditor.offered).toBe(true);
    expect(mapEditor.actions.map((action) => action.label)).toEqual(['マップエディター']);
  });

  it('marks what pressing a command leaves standing as the menus mark it, a tool in hand said to be in use', () => {
    const view = seatedAs(PeerRole.GameMaster);
    TestBed.inject(RulerService).inHand.set(true);
    const [ruler] = entryOf(view, 'ruler').actions;

    expect(ruler).toMatchObject({ mark: 'tool', markOn: true, label: '物差し（使用中）' });
  });

  it('leaves out of what can be pressed the things that draw themselves on a toolbar', () => {
    const turnOrder = entryOf(seatedAs(PeerRole.GameMaster), 'turnOrder');

    expect(commandsOf(turnOrder)).toEqual(['turnNext', 'turnPrev', 'turnFocus', 'widgetTurnBar']);
  });

  it('offers a player only what a player is offered of an entry', () => {
    const turnOrder = entryOf(seatedAs(PeerRole.Player), 'turnOrder');

    expect(commandsOf(turnOrder)).toEqual(['turnFocus', 'widgetTurnBar']);
  });

  it('says which menu of this screen keeps an entry, and inside which small menu', () => {
    const view = seatedAs(PeerRole.GameMaster);

    expect(placeTextsOf(entryOf(view, 'mapEditor'))).toEqual(['メニューの「テーブル関連」']);
    expect(placeTextsOf(entryOf(view, 'objectList'))).toEqual(['メニューの「テーブル関連」', 'GMツール']);
  });

  it('names a place once where several commands of an entry sit together, and each menu that holds one', () => {
    const view = seatedAs(PeerRole.Player);

    expect(placeTextsOf(entryOf(view, 'pieceOverlays'))).toEqual(['メニューの「表示」', 'PLツール']);
    expect(placeTextsOf(entryOf(view, 'ruler'))).toEqual(['メニューの「テーブル関連」', 'PLツール']);
  });

  it('holds, for each place, what is lit to show it: the menu, the entry and the small menu to open first', () => {
    const view = seatedAs(PeerRole.GameMaster);

    expect(entryOf(view, 'mapEditor').places[0].spot).toEqual({
      surface: 'fab',
      item: 'mapEditor',
      group: 'table',
    });
    expect(entryOf(view, 'objectList').places[1].spot).toEqual({
      surface: 'gmToolbar',
      item: 'objectList',
      group: null,
    });
  });

  it('lights a place it is asked to show', () => {
    const view = seatedAs(PeerRole.GameMaster);
    const spotlight = TestBed.inject(PlaceSpotlightService);

    view.showPlace(entryOf(view, 'objectList').places[1]);

    expect(spotlight.shown()).toEqual({ surface: 'gmToolbar', item: 'objectList', group: null });
    spotlight.clear();
  });

  describe('the first steps of the seat', () => {
    it('follow the way this screen has arranged its menus, and have nowhere to light for a command taken off them', () => {
      const view = seatedAs(PeerRole.GameMaster);
      const music = () => view.firstSteps().find((step) => step.id === 'music')!;
      expect(music().spot).toEqual({ surface: 'fab', item: 'jukebox', group: 'media' });

      TestBed.inject(MenuLayoutService).save('fab', { nodes: [{ id: 'jukebox', command: 'jukebox' }] });
      expect(music().spot).toEqual({ surface: 'fab', item: 'jukebox', group: null });

      TestBed.inject(MenuLayoutService).save('fab', { nodes: [] });
      expect(music().spot).toBeNull();
    });

    it('send a seat that has the dock to its tile before any menu, and tell two seats’ steps apart', () => {
      const view = seatedAs(PeerRole.Player);
      const piece = view.firstSteps().find((step) => step.id === 'piece')!;

      expect(piece.spot).toEqual({ surface: 'dock', item: 'character', group: null });
      expect(piece.key).toBe('player:piece');
      expect(view.firstStepSeat()).toBe('player');
    });

    it('send a player the room keeps from making things to no tile the dock does not draw for them', () => {
      sitAsPlayerInRoom();
      keepPlayersFromMaking(true);
      try {
        const view = TestBed.inject(FeatureGuideViewService);
        const dockTilesOf = (id: string) =>
          entryOf(view, id)
            .places.filter((place) => place.spot.surface === 'dock')
            .map((place) => place.spot.item);

        expect(view.firstSteps().find((step) => step.id === 'piece')!.spot?.surface).not.toBe('dock');
        expect(dockTilesOf('cards')).toEqual([]);
        expect(dockTilesOf('notes')).toEqual([]);
        expect(dockTilesOf('range')).toEqual(['range']);
      } finally {
        keepPlayersFromMaking(false);
      }
    });
  });

  it('follows the way this screen has arranged its menus', () => {
    const view = seatedAs(PeerRole.GameMaster);
    TestBed.inject(MenuLayoutService).save('fab', { nodes: [{ id: 'mapEditor', command: 'mapEditor' }] });

    expect(placeTextsOf(entryOf(view, 'mapEditor'))).toEqual(['メニュー']);
  });

  it('says so where an entry can be opened from here though no menu of this screen holds it', () => {
    const view = seatedAs(PeerRole.GameMaster);

    expect(placeTextsOf(entryOf(view, 'topDownLook'))).toEqual([]);
    expect(entryOf(view, 'topDownLook').unplaced).toBe(true);
    expect(entryOf(view, 'mapEditor').unplaced).toBe(false);
    expect(entryOf(view, 'notes').unplaced).toBe(false);
  });

  it('writes the key that brings an entry out, as the list of keys writes it', () => {
    const view = seatedAs(PeerRole.Player);

    expect(entryOf(view, 'ruler').keys).toBe('M');
    expect(entryOf(view, 'featureGuide').keys).toBe('Ctrl+K');
    expect(entryOf(view, 'inventory').keys).toBe('');
  });

  it('writes the way to an entry that no menu shows, and none for one a menu opens', () => {
    const view = seatedAs(PeerRole.Player);

    expect(entryOf(view, 'notes').way).toContain('「共有メモを作成」');
    expect(entryOf(view, 'inventory').way).toBe('');
  });

  it('finds an entry by another word it is known by, and gathers what it found under its sections', () => {
    const view = seatedAs(PeerRole.Player);
    const found = view.search('bgm');

    expect(found[0].entry.id).toBe('jukebox');
    expect(view.sectionsOf([found[0]]).map((held) => held.section)).toEqual(['media']);
  });

  it('finds the hotbar and the window layouts by handing them out in chat, as both can be', () => {
    const found = seatedAs(PeerRole.Player)
      .search('配る')
      .map((held) => held.entry.id);

    expect(found).toEqual(expect.arrayContaining(['hotbar', 'panelLayouts']));
  });

  it('presses a command as a menu would', () => {
    const view = seatedAs(PeerRole.GameMaster);
    const run = vi.spyOn(TestBed.inject(MenuCommandService), 'run').mockReturnValue('done');

    view.run(entryOf(view, 'mapEditor').actions[0]);

    expect(run.mock.calls[0][0].key).toBe('mapEditor');
  });

  it('opens the guide turned to an entry, and only turns it where it already stands', () => {
    const view = seatedAs(PeerRole.Player);
    const panels = TestBed.inject(RoomPanelService);
    const open = vi.spyOn(panels, 'open').mockImplementation(() => undefined);
    const standing = vi.spyOn(panels, 'isOpen').mockReturnValue(false);

    view.openGuide('range');
    expect(open).toHaveBeenCalledWith('featureGuide');
    expect(TestBed.inject(FeatureGuideService).asked()?.id).toBe('range');

    standing.mockReturnValue(true);
    view.openGuide('notes');
    expect(open).toHaveBeenCalledTimes(1);
    expect(TestBed.inject(FeatureGuideService).asked()?.id).toBe('notes');
  });
});

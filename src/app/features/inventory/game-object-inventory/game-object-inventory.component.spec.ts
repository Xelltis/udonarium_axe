import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ResourceSliderService } from '@axe/application/character/resource-slider.service';
import { StatusAilmentService } from '@axe/application/character/status-ailment.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { TableFocusService } from '@axe/application/tabletop/table-focus.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { PanelFrame, PanelService } from '@axe/application/ui/panel.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { Network } from '@axe/core/network/network';
import { GameCharacter } from '@axe/domain/character/game-character';
import { resourceElementsOf } from '@axe/domain/character/resource-catalog';
import { StatusAilmentCatalog } from '@axe/domain/character/status-ailment-catalog';
import { DataElement, DataElementType } from '@axe/domain/data/data-element';
import { DataSummarySetting } from '@axe/domain/data/data-summary-setting';
import { SoundEffect } from '@axe/domain/media/sound-effect';
import { Party } from '@axe/domain/party/party';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { GameObjectInventoryComponent } from '@axe/features/inventory/game-object-inventory/game-object-inventory.component';
import { PERSONAL_INVENTORY_TAB } from '@axe/features/inventory/game-object-inventory/inventory-list';
import { InventoryObjectDrag } from '@axe/features/inventory/game-object-inventory/inventory-object-drag';
import { InventoryRoundService } from '@axe/features/inventory/inventory-round.service';
import { InventoryViewPreferenceService } from '@axe/features/inventory/inventory-view-preference.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { expectPanelDragRecovery, PanelDragTestHostComponent } from '@axe/testing/panel-drag-recovery';
import { installPanelLayer } from '@axe/testing/panel-layer';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { PanelBody } from '@axe/ui/components/ui-panel/panel-body';

/** Stands the panel in a frame shrunk to its content or let out, which it reads as its own (see `PanelService.isShrunk`). */
function standShrunk(panel: PanelService, shrunk: boolean, folded = false): void {
  panel.attachTo({ isFolded: () => folded, isShrunk: () => shrunk } as unknown as PanelFrame);
}

describe('GameObjectInventoryComponent', () => {
  function drag(panel: GameObjectInventoryComponent): InventoryObjectDrag {
    return (panel as unknown as { drag: InventoryObjectDrag }).drag;
  }

  let component: GameObjectInventoryComponent;
  let fixture: ComponentFixture<GameObjectInventoryComponent>;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [GameObjectInventoryComponent, PanelDragTestHostComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    // The way of reading it is remembered per browser, and the narrowing is shared by every
    // inventory window, so a spec that changes either would hand the next one its leavings.
    localStorage.removeItem('ui-inventory-view');
    localStorage.removeItem('ui-inventory-parts');
    fixture = TestBed.createComponent(GameObjectInventoryComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    localStorage.removeItem('ui-inventory-view');
    Config.forget();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('registers its effect in the constructor, so nothing is set up outside an injection context', () => {
    expect(() => fixture.detectChanges()).not.toThrow();
  });

  it('lets the panel take the pointer again once the drag ends', async () => {
    await expectPanelDragRecovery(GameObjectInventoryComponent);
  });

  describe('moving the round', () => {
    function beSeat(role: PeerRole): void {
      PeerCursor.myCursor = { role, identifier: 'seat-cursor' } as PeerCursor;
    }

    async function draw(): Promise<string[]> {
      fixture.detectChanges();
      await fixture.whenStable();
      return [...(fixture.nativeElement as HTMLElement).querySelectorAll('i.material-icons')].map(
        (icon) => icon.textContent?.trim() ?? ''
      );
    }

    it('draws a spectator no way to press it', async () => {
      beSeat(PeerRole.Guest);

      const icons = await draw();

      expect(icons).not.toContain('fast_forward');
      expect(icons).not.toContain('fast_rewind');
      expect(icons).not.toContain('restart_alt');
      expect(icons).not.toContain('chevron_right');
    });

    it('draws it for a player', async () => {
      beSeat(PeerRole.Player);

      const icons = await draw();

      expect(icons).toContain('fast_forward');
      expect(icons).toContain('fast_rewind');
      expect(icons).toContain('restart_alt');
      expect(icons).toContain('chevron_right');
    });
  });

  describe('waiting to step in', () => {
    let pieces: GameCharacter[];
    let turnOrder: TurnOrderService;

    beforeEach(() => {
      PeerCursor.myCursor = { role: PeerRole.GameMaster, identifier: 'seat-cursor' } as PeerCursor;
      vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockReturnValue(undefined as never);
      const turnState = TurnState.instance;
      Object.assign(turnState, {
        round: 0,
        phase: 'idle',
        currentIdentifier: '',
        currentSide: '',
        actedIdentifiers: [],
        history: '[]',
        holding: '',
      });
      pieces = ['先手', '中手', '後手'].map((name) => {
        const piece = GameCharacter.create(name, 1, '');
        piece.setLocation('table');
        return piece;
      });
      turnOrder = TestBed.inject(TurnOrderService);
      turnOrder.next();
      turnOrder.next();
    });

    afterEach(() => {
      turnOrder.reset();
      TurnState.instance.history = '[]';
      vi.restoreAllMocks();
    });

    it('holds the piece whose turn it is from the round strip, and marks it on its row', async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      const hold = fixture.nativeElement.querySelector('[data-testid="turn-hold"]') as HTMLButtonElement;
      expect(turnOrder.currentIdentifier).toBe(pieces[0].identifier);
      expect(hold.disabled).toBe(false);

      hold.click();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(turnOrder.isHeld(pieces[0].identifier)).toBe(true);
      expect(turnOrder.currentIdentifier).toBe(pieces[1].identifier);
      expect(fixture.nativeElement.querySelectorAll('[data-testid="inventory-turn-held"]')).toHaveLength(1);
    });

    it('steps a waiting piece in from the button on its row, and goes back to the turn it stepped into', () => {
      turnOrder.hold(pieces[0].identifier);

      component.setTurnOrder(new Event('click'), pieces[0]);
      expect(turnOrder.currentIdentifier).toBe(pieces[0].identifier);

      turnOrder.next();
      expect(turnOrder.currentIdentifier).toBe(pieces[1].identifier);
    });
  });

  describe('the round with a piece riding a mount', () => {
    it('draws the mount and a second rider on the round as small rounds on the one riding in front', async () => {
      const [knight, horse, squire] = ['騎士', '馬', '従者'].map((name) => {
        const piece = GameCharacter.create(name, 1, '');
        piece.setLocation('table');
        return piece;
      });
      horse.mountable = '1';
      knight.ridingOn = horse.identifier;
      squire.ridingOn = horse.identifier;
      squire.rideSeat = 'passenger';
      standShrunk(TestBed.inject(PanelService), true);

      fixture.detectChanges();
      await fixture.whenStable();
      const element = fixture.nativeElement as HTMLElement;
      const rounds = [...element.querySelectorAll('[data-turn-piece]')].map((round) =>
        round.getAttribute('aria-label')!
      );
      const riding = rounds.find((round) => round.startsWith('騎士'));

      expect(riding).toContain('一緒に動く: 馬, 従者');
      expect(rounds.some((round) => round.startsWith('馬'))).toBe(false);
      expect(element.querySelectorAll('[data-testid="turn-companions"] > span')).toHaveLength(2);
      standShrunk(TestBed.inject(PanelService), false);
    });
  });

  describe('the round shown side by side', () => {
    function putOnTable(name: string, party = ''): GameCharacter {
      const character = GameCharacter.create(name, 1, '');
      character.setLocation('table');
      character.partyIdentifier = party;
      return character;
    }

    it('shows no sides while the round is taken one piece at a time', () => {
      putOnTable('だれか');

      expect(TestBed.inject(InventoryRoundService).sides()).toEqual([]);
      expect(TestBed.inject(InventoryRoundService).currentSide()).toBe('');
    });

    it('names on the round only the pieces this reader can see, and no side made only of the unseen', () => {
      const heroes = new Party();
      heroes.name = '味方';
      heroes.initialize();
      const monsters = new Party();
      monsters.name = '敵';
      monsters.initialize();
      putOnTable('勇者', heroes.identifier);
      putOnTable('闇の魔物', monsters.identifier);
      Config.instance.turnOrderMode = 'faction';
      vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation(
        (character) => character.name !== '闇の魔物'
      );

      expect(
        TestBed.inject(InventoryRoundService)
          .sides()
          .map((group) => group.name)
      ).toEqual(['味方']);
      expect(
        TestBed.inject(InventoryRoundService)
          .order()
          .map((piece) => piece.name)
      ).toEqual(['勇者']);
    });

    it('gathers the pieces under the party each is on', () => {
      const heroes = new Party();
      heroes.name = '味方';
      heroes.initialize();
      putOnTable('勇者', heroes.identifier);
      putOnTable('通りすがり');
      Config.instance.turnOrderMode = 'faction';

      const sides = TestBed.inject(InventoryRoundService).sides();

      expect(sides.map((group) => group.name)).toEqual(['味方', '無所属']);
      expect(sides[0].members.map((piece) => piece.name)).toEqual(['勇者']);
      expect(sides[1].members.map((piece) => piece.name)).toEqual(['通りすがり']);
    });

    it('heads the round strip with each side, and marks the one whose phase it is', async () => {
      const heroes = new Party();
      heroes.name = '味方';
      heroes.initialize();
      const monsters = new Party();
      monsters.name = '敵';
      monsters.initialize();
      putOnTable('勇者', heroes.identifier);
      putOnTable('魔物', monsters.identifier);
      Config.instance.turnOrderMode = 'faction';
      Config.instance.factionSkipUnassigned = true;
      standShrunk(TestBed.inject(PanelService), true);

      fixture.detectChanges();
      await fixture.whenStable();

      const headings = [...(fixture.nativeElement as HTMLElement).querySelectorAll('[title="味方"], [title="敵"]')];
      expect(headings.map((node) => node.getAttribute('title'))).toEqual(['味方', '敵']);
    });

    it('heads the full list with each side as well as the round strip', async () => {
      const heroes = new Party();
      heroes.name = '味方';
      heroes.initialize();
      const monsters = new Party();
      monsters.name = '敵';
      monsters.initialize();
      putOnTable('勇者', heroes.identifier);
      putOnTable('魔物', monsters.identifier);
      Config.instance.turnOrderMode = 'faction';
      Config.instance.factionSkipUnassigned = true;

      fixture.detectChanges();
      await fixture.whenStable();

      const headings = [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll(
          '[data-testid="inventory-side-heading"] span:nth-child(2)'
        ),
      ];
      expect(headings.map((node) => node.textContent?.trim())).toEqual(['味方', '敵']);
    });

    it('heads the table view with each side too', async () => {
      const heroes = new Party();
      heroes.name = '味方';
      heroes.initialize();
      putOnTable('勇者', heroes.identifier);
      Config.instance.turnOrderMode = 'faction';
      Config.instance.factionSkipUnassigned = true;
      TestBed.inject(GameObjectInventoryService).tableDataTag = 'HP';
      component.setViewMode('table');

      fixture.detectChanges();
      await fixture.whenStable();

      const headings = [
        ...(fixture.nativeElement as HTMLElement).querySelectorAll(
          '[data-testid="inventory-table-side-heading"] span span:nth-child(2)'
        ),
      ];
      expect(headings.map((node) => node.textContent?.trim())).toEqual(['味方']);
    });

    it('leaves the list unheaded while the round is taken one piece at a time', async () => {
      putOnTable('だれか');

      fixture.detectChanges();
      await fixture.whenStable();

      expect(component.sideBands()).toBeNull();
      expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="inventory-side-heading"]')).toBeNull();
    });

    it('takes the colour of the party for the side', () => {
      const heroes = new Party();
      heroes.name = '味方';
      heroes.color = '#7dd3fc';
      heroes.initialize();
      putOnTable('勇者', heroes.identifier);
      Config.instance.turnOrderMode = 'faction';

      expect(TestBed.inject(InventoryRoundService).sides()[0].color).toBe('#7dd3fc');
    });
  });

  describe('searching the list', () => {
    function putOnTable(name: string): GameCharacter {
      const character = GameCharacter.create(name, 1, '');
      character.setLocation('table');
      return character;
    }

    function putInShared(name: string): GameCharacter {
      const character = GameCharacter.create(name, 1, '');
      character.setLocation('common');
      return character;
    }

    afterEach(() => {
      // Personal folders live on the device, so they outlive the store cleanup too.
      localStorage.clear();
      // The summary settings are a synced singleton, so its folders outlive the store cleanup.
      DataSummarySetting.forget();
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it('shows everything while the search is empty', () => {
      putOnTable('ゴブリン');
      putOnTable('村長');

      expect(component.hasQuery()).toBe(false);
      expect(
        component
          .filteredRows()
          .map((row) => row.object.name)
          .sort()
      ).toEqual(['ゴブリン', '村長']);
    });

    it('keeps only what the search matches', () => {
      putOnTable('ゴブリン');
      putOnTable('村長');

      component.searchQuery.set('村長');

      expect(component.filteredRows().map((row) => row.object.name)).toEqual(['村長']);
    });

    it('wants every word of the search', () => {
      putOnTable('ゴブリン戦士');
      putOnTable('ゴブリン魔術師');

      component.searchQuery.set('ゴブリン 戦士');

      expect(component.filteredRows().map((row) => row.object.name)).toEqual(['ゴブリン戦士']);
    });

    it('leaves the table flat, since that is the board rather than the stock', () => {
      const goblin = putOnTable('ゴブリン');
      goblin.folderName = '第1話';

      expect(component.selectTab()).toBe('table');
      expect(component.folders.foldersApply()).toBe(false);
      expect(component.folders.hasFolders()).toBe(true);
      expect(component.folders.showTree()).toBe(false);
    });

    it('leaves the graveyard flat too, since it is what has already left the table', () => {
      component.selectTab.set('graveyard');

      expect(component.folders.foldersApply()).toBe(false);
    });

    it('files what is shared apart from what is personal', () => {
      const shared = putInShared('ゴブリン');
      shared.folderName = '第1話';
      component.selectTab.set('common');
      component.folders.createFolder();

      component.selectTab.set('graveyard');
      expect(component.folders.declaredFolderPaths()).toEqual([]);

      component.selectTab.set('common');
      expect(component.folders.declaredFolderPaths()).toEqual(['フォルダ1']);
      expect(component.folders.knownFolderPaths()).toEqual(['フォルダ1', '第1話']);
    });

    it('gathers the rows into the folders they name', () => {
      const goblin = putInShared('ゴブリン');
      goblin.folderName = '第1話/洞窟';
      putInShared('村長');
      component.selectTab.set('common');

      expect(component.folders.showTree()).toBe(true);
      expect(component.folders.folderTree().roots.map((node) => node.path)).toEqual(['第1話']);
      expect(component.folders.folderTree().roots[0].totalCount).toBe(1);
      expect(component.folders.folderTree().loose.map((row) => row.object.name)).toEqual(['村長']);
    });

    it('leaves the list flat while nothing is in a folder', () => {
      putInShared('ゴブリン');
      putInShared('村長');
      component.selectTab.set('common');

      expect(component.folders.hasFolders()).toBe(false);
      expect(component.folders.showTree()).toBe(false);
    });

    it('folds a folder away and opens it again', () => {
      const goblin = putOnTable('ゴブリン');
      goblin.folderName = '第1話';

      component.folders.toggleFolder('第1話');
      expect(component.folders.isFolderCollapsed('第1話')).toBe(true);

      component.folders.toggleFolder('第1話');
      expect(component.folders.isFolderCollapsed('第1話')).toBe(false);
    });

    describe('opening with the folders folded up, where this reader asked for that', () => {
      /** A second inventory, opened after the reader has said how they want one opened. */
      function opened(): GameObjectInventoryComponent {
        const second = TestBed.createComponent(GameObjectInventoryComponent);
        second.detectChanges();
        return second.componentInstance;
      }

      it('opens a room of folders folded up', () => {
        const goblin = putInShared('ゴブリン');
        goblin.folderName = '第1話';
        TestBed.inject(InventoryViewPreferenceService).setFoldsOnOpen(true);

        const panel = opened();
        panel.selectTab.set('common');
        TestBed.tick();

        expect(panel.folders.isFolderCollapsed('第1話')).toBe(true);
      });

      it('leaves the pieces in no folder where they were', () => {
        const goblin = putInShared('ゴブリン');
        goblin.folderName = '第1話';
        putInShared('村長');
        TestBed.inject(InventoryViewPreferenceService).setFoldsOnOpen(true);

        const panel = opened();
        panel.selectTab.set('common');
        TestBed.tick();

        expect(panel.folders.isFolderCollapsed('')).toBe(false);
      });

      it('opens them as it always has where nobody asked', () => {
        const goblin = putInShared('ゴブリン');
        goblin.folderName = '第1話';

        const panel = opened();
        panel.selectTab.set('common');
        TestBed.tick();

        expect(panel.folders.isFolderCollapsed('第1話')).toBe(false);
      });

      it('folds the shared folders when the panel opens on the table and is moved over to them', () => {
        const goblin = putOnTable('ゴブリン');
        goblin.folderName = '第1話';
        const villager = putInShared('村長');
        villager.folderName = '村';
        TestBed.inject(InventoryViewPreferenceService).setFoldsOnOpen(true);
        const panel = opened();
        TestBed.tick();

        panel.selectTab.set('common');
        TestBed.tick();

        expect(panel.folders.isFolderCollapsed('村')).toBe(true);
      });

      it('folds the shared folders after the reader has been through their own', () => {
        const mine = putInShared('相棒');
        mine.setLocation(Network.instance.peerId);
        mine.folderName = '手持ち';
        const villager = putInShared('村長');
        villager.folderName = '村';
        TestBed.inject(InventoryViewPreferenceService).setFoldsOnOpen(true);
        const panel = opened();
        panel.selectTab.set(PERSONAL_INVENTORY_TAB);
        TestBed.tick();

        panel.selectTab.set('common');
        TestBed.tick();

        expect(panel.folders.isFolderCollapsed('村')).toBe(true);
        panel.selectTab.set(PERSONAL_INVENTORY_TAB);
        TestBed.tick();
        expect(panel.folders.isFolderCollapsed('手持ち')).toBe(true);
      });

      it('waits for a search to be cleared before folding a tab first looked at during it', () => {
        const goblin = putInShared('ゴブリン');
        goblin.folderName = '第1話';
        const villager = putInShared('村長');
        villager.folderName = '村';
        TestBed.inject(InventoryViewPreferenceService).setFoldsOnOpen(true);
        const panel = opened();
        panel.searchQuery.set('村長');
        panel.selectTab.set('common');
        TestBed.tick();

        panel.clearSearch();
        TestBed.tick();

        expect(panel.folders.isFolderCollapsed('第1話')).toBe(true);
        expect(panel.folders.isFolderCollapsed('村')).toBe(true);
      });

      it('leaves a folder opened on one tab open when another tab with one of that name is first looked at', () => {
        const shared = putInShared('村長');
        shared.folderName = '村';
        const mine = putInShared('相棒');
        mine.setLocation(Network.instance.peerId);
        mine.folderName = '村';
        TestBed.inject(InventoryViewPreferenceService).setFoldsOnOpen(true);
        const panel = opened();
        panel.selectTab.set('common');
        TestBed.tick();
        panel.folders.toggleFolder('村');

        panel.selectTab.set(PERSONAL_INVENTORY_TAB);
        TestBed.tick();
        expect(panel.folders.isFolderCollapsed('村')).toBe(true);
        panel.selectTab.set('common');
        TestBed.tick();

        expect(panel.folders.isFolderCollapsed('村')).toBe(false);
      });

      it('leaves the first folder made on a tab that had none open, with what was filed into it', () => {
        const villager = putInShared('村長');
        TestBed.inject(InventoryViewPreferenceService).setFoldsOnOpen(true);
        const panel = opened();
        panel.selectTab.set('common');
        TestBed.tick();

        panel.folders.createFolderFor(villager);
        TestBed.tick();

        expect(villager.folderName).not.toBe('');
        expect(panel.folders.isFolderCollapsed(villager.folderName)).toBe(false);
      });

      it('folds the folders of a room arriving with its loose pieces before its filed ones', () => {
        putInShared('村長');
        TestBed.inject(InventoryViewPreferenceService).setFoldsOnOpen(true);
        const panel = opened();
        panel.selectTab.set('common');
        TestBed.tick();

        const goblin = putInShared('ゴブリン');
        goblin.folderName = '第1話';
        TestBed.inject(GameObjectInventoryService).notifyInventoryUpdate();
        TestBed.tick();

        expect(panel.folders.isFolderCollapsed('第1話')).toBe(true);
      });

      it('leaves a folder the reader opens afterwards open', () => {
        const goblin = putInShared('ゴブリン');
        goblin.folderName = '第1話';
        TestBed.inject(InventoryViewPreferenceService).setFoldsOnOpen(true);
        const panel = opened();
        panel.selectTab.set('common');
        TestBed.tick();

        panel.folders.toggleFolder('第1話');
        TestBed.tick();

        expect(panel.folders.isFolderCollapsed('第1話')).toBe(false);
      });
    });

    it('opens every folder while a search is on, without forgetting what was folded', () => {
      const goblin = putOnTable('ゴブリン');
      goblin.folderName = '第1話';
      component.folders.toggleFolder('第1話');

      component.searchQuery.set('ゴブリン');
      expect(component.folders.isFolderCollapsed('第1話')).toBe(false);

      component.clearSearch();
      expect(component.folders.isFolderCollapsed('第1話')).toBe(true);
    });

    it('normalizes a rough folder before putting a character in it', () => {
      const goblin = putInShared('ゴブリン');
      component.selectTab.set('common');

      component.folders.setFolder(goblin, ' 第1話 // 洞窟 ');

      expect(goblin.folderName).toBe('第1話/洞窟');
    });

    it('carries a renamed folder down through everything inside it', () => {
      const deep = putInShared('ゴブリン');
      deep.folderName = '第1話/洞窟';
      const shallow = putInShared('村長');
      shallow.folderName = '第1話';
      component.selectTab.set('common');

      component.folders.renameFolder('第1話', '序章');

      expect(shallow.folderName).toBe('序章');
      expect(deep.folderName).toBe('序章/洞窟');
    });

    it('leaves a folder alone whose name merely starts the same way', () => {
      const lookalike = putInShared('ゴブリン');
      lookalike.folderName = '第1話大全';
      component.selectTab.set('common');

      component.folders.renameFolder('第1話', '序章');

      expect(lookalike.folderName).toBe('第1話大全');
    });

    it('makes a folder with a name of its own and opens it for renaming', () => {
      const goblin = putInShared('ゴブリン');
      component.selectTab.set('common');

      component.folders.createFolderFor(goblin);

      expect(goblin.folderName).toBe('フォルダ1');
      expect(component.folders.isEditingFolder('フォルダ1')).toBe(true);
    });

    it('does not hand out a folder name that is already taken', () => {
      const taken = putInShared('村長');
      taken.folderName = 'フォルダ1';
      const goblin = putInShared('ゴブリン');
      component.selectTab.set('common');

      component.folders.createFolderFor(goblin);

      expect(goblin.folderName).toBe('フォルダ2');
    });

    it('renames on commit and leaves the name alone when the edit is dropped', () => {
      const goblin = putInShared('ゴブリン');
      goblin.folderName = '第1話';
      component.selectTab.set('common');

      component.folders.startFolderRename('第1話');
      component.folders.cancelFolderRename();
      component.folders.commitFolderRename('第1話', '序章');
      expect(goblin.folderName).toBe('第1話');

      component.folders.startFolderRename('第1話');
      component.folders.commitFolderRename('第1話', '序章');
      expect(goblin.folderName).toBe('序章');
    });

    it('renames to what the name field holds when it is committed from the field', () => {
      const goblin = putInShared('ゴブリン');
      goblin.folderName = '第1話';
      component.selectTab.set('common');
      const field = document.createElement('input');
      field.value = '序章';
      const typed = new Event('blur');
      Object.defineProperty(typed, 'target', { value: field });

      component.folders.startFolderRename('第1話');
      component.folders.commitFolderRenameFrom('第1話', typed, true);

      expect(goblin.folderName).toBe('序章');
    });

    it('makes a folder with nothing in it yet', () => {
      component.selectTab.set('common');
      component.folders.createFolder();

      expect(component.folders.declaredFolderPaths()).toEqual(['フォルダ1']);
      expect(component.folders.hasFolders()).toBe(true);
      expect(component.folders.folderTree().roots.map((node) => node.path)).toEqual(['フォルダ1']);
      expect(component.folders.folderTree().roots[0].totalCount).toBe(0);
    });

    it('makes a folder inside the one it was asked from', () => {
      component.selectTab.set('common');
      component.folders.createFolder();

      component.folders.createFolder('フォルダ1');

      expect(component.folders.declaredFolderPaths()).toEqual(['フォルダ1', 'フォルダ1/フォルダ2']);
      expect(component.folders.folderTree().roots[0].children.map((node) => node.name)).toEqual(['フォルダ2']);
    });

    it('keeps an empty folder standing after the last character leaves it', () => {
      const goblin = putInShared('ゴブリン');
      component.selectTab.set('common');
      component.folders.createFolderFor(goblin);

      component.folders.setFolder(goblin, '');

      expect(component.folders.folderTree().roots.map((node) => node.path)).toEqual(['フォルダ1']);
      expect(component.folders.folderTree().loose.map((row) => row.object.name)).toEqual(['ゴブリン']);
    });

    it('deletes an empty folder without asking', () => {
      component.selectTab.set('common');
      component.folders.createFolder();

      component.folders.deleteFolder('フォルダ1');

      expect(component.folders.declaredFolderPaths()).toEqual([]);
      expect(component.folders.hasFolders()).toBe(false);
    });

    it('takes what is inside back to unfiled when a folder is deleted', async () => {
      const goblin = putInShared('ゴブリン');
      goblin.folderName = '第1話/洞窟';
      component.selectTab.set('common');
      vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);

      await component.folders.deleteFolder('第1話');

      expect(goblin.folderName).toBe('');
    });

    it('leaves a folder alone when the deletion is called off', async () => {
      const goblin = putInShared('ゴブリン');
      goblin.folderName = '第1話';
      component.selectTab.set('common');
      vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(false);

      await component.folders.deleteFolder('第1話');

      expect(goblin.folderName).toBe('第1話');
    });

    it('files what sits in a location nobody claimed, which the shared tab also lists', async () => {
      const orphan = GameCharacter.create('置き去り', 1, '');
      orphan.setLocation('some-peer-who-left');
      orphan.folderName = '第1話';
      component.selectTab.set('common');

      component.folders.renameFolder('第1話', '序章');

      expect(orphan.folderName).toBe('序章');
    });

    it('refuses a rename that would push what is inside past the depth limit', () => {
      const deep = putInShared('ゴブリン');
      deep.folderName = '第1話/洞窟/最奥/宝物庫';
      component.selectTab.set('common');

      expect(component.folders.renameFolder('第1話', '序章/導入')).toBe(false);
      expect(deep.folderName).toBe('第1話/洞窟/最奥/宝物庫');
    });

    it('keeps the editor open on a name it could not take', () => {
      const goblin = putInShared('ゴブリン');
      goblin.folderName = '第1話';
      component.selectTab.set('common');
      component.folders.startFolderRename('第1話');

      component.folders.commitFolderRename('第1話', '   ');

      expect(component.folders.isEditingFolder('第1話')).toBe(true);
    });

    it('offers no folder inside one already at the depth limit', () => {
      const deep = putInShared('ゴブリン');
      deep.folderName = '第1話/洞窟/最奥/宝物庫';
      component.selectTab.set('common');

      expect(component.folders.canNestInside('第1話/洞窟/最奥/宝物庫')).toBe(false);
      component.folders.createFolder('第1話/洞窟/最奥/宝物庫');

      expect(component.folders.declaredFolderPaths()).toEqual([]);
      expect(deep.folderName).toBe('第1話/洞窟/最奥/宝物庫');
    });

    it('ignores a fold while a search is holding everything open', () => {
      const goblin = putInShared('ゴブリン');
      goblin.folderName = '第1話';
      component.selectTab.set('common');
      component.searchQuery.set('ゴブリン');

      component.folders.toggleFolder('第1話');
      component.clearSearch();

      expect(component.folders.isFolderCollapsed('第1話')).toBe(false);
    });

    it('keeps personal folders off the room and out of the shared tab', () => {
      component.selectTab.set(component.inventoryTypes()[2]);
      component.folders.createFolder();

      expect(component.folders.declaredFolderPaths()).toEqual(['フォルダ1']);
      expect(TestBed.inject(GameObjectInventoryService).folderPaths).toEqual([]);

      component.selectTab.set('common');
      expect(component.folders.declaredFolderPaths()).toEqual([]);
    });

    it('renames a character who has stepped out onto the table along with the folder', () => {
      const away = putInShared('ゴブリン');
      away.folderName = '第1話';
      away.setLocation('table');
      component.selectTab.set('common');

      component.folders.renameFolder('第1話', '序章');

      expect(away.folderName).toBe('序章');
    });

    it('drops a name it could not take when the field is left rather than holding it', () => {
      const goblin = putInShared('ゴブリン');
      goblin.folderName = '第1話';
      component.selectTab.set('common');
      component.folders.startFolderRename('第1話');

      component.folders.commitFolderRename('第1話', '   ', true);

      expect(component.folders.isEditingFolder('第1話')).toBe(false);
      expect(goblin.folderName).toBe('第1話');
    });

    it('forgets a drag whose release never arrives', () => {
      const goblin = putInShared('ゴブリン');
      component.selectTab.set('common');
      vi.spyOn(document, 'elementFromPoint').mockReturnValue(folderHeading('第1話'));
      drag(component).down(pointerAt(0, 0), goblin);
      drag(component).move(pointerAt(40, 40));

      drag(component).cancel();
      drag(component).up(pointerAt(40, 40));

      expect(goblin.folderName).toBe('');
    });

    it('searches the shown side of a resource as well as its maximum', () => {
      const goblin = putInShared('ゴブリン');
      // Only what is on show is searched, so the item has to be one of the columns.
      TestBed.inject(GameObjectInventoryService).dataTag = 'HP';
      component.selectTab.set('common');
      const hp = goblin.detailDataElement?.getFirstElementByName('HP');
      expect(hp).toBeTruthy();
      hp!.currentValue = 7;

      component.searchQuery.set('7');

      expect(component.filteredRows().map((row) => row.object.name)).toEqual(['ゴブリン']);
    });

    it('leaves the other scope alone when a folder of the same name is renamed', () => {
      const shared = putInShared('ゴブリン');
      shared.folderName = '第1話';
      const mine = GameCharacter.create('相棒', 1, '');
      mine.setLocation(Network.instance.peerId);
      mine.folderName = '第1話';

      component.selectTab.set(PERSONAL_INVENTORY_TAB);
      component.folders.renameFolder('第1話', '序章');

      expect(mine.folderName).toBe('序章');
      expect(shared.folderName).toBe('第1話');
    });

    it('leaves the other scope alone when a folder of the same name is deleted', async () => {
      const shared = putInShared('ゴブリン');
      shared.folderName = '第1話';
      const mine = GameCharacter.create('相棒', 1, '');
      mine.setLocation(Network.instance.peerId);
      mine.folderName = '第1話';
      vi.spyOn(TestBed.inject(ConfirmService), 'ask').mockResolvedValue(true);

      component.selectTab.set(PERSONAL_INVENTORY_TAB);
      await component.folders.deleteFolder('第1話');

      expect(mine.folderName).toBe('');
      expect(shared.folderName).toBe('第1話');
    });

    it('holds still on collapse-all while a search is open', () => {
      component.selectTab.set('common');
      component.folders.createFolder();
      component.folders.createFolder();
      component.searchQuery.set('フォルダ1');

      component.folders.collapseAllFolders();

      expect(component.folders.collapsedFolders().size).toBe(0);
    });

    it('merges rather than doubles up when a folder is renamed onto another', () => {
      component.selectTab.set('common');
      component.folders.createFolder();
      component.folders.createFolder();

      component.folders.renameFolder('フォルダ2', 'フォルダ1');

      expect(component.folders.declaredFolderPaths()).toEqual(['フォルダ1']);
    });

    it('carries a rename through the folders it has been told about', () => {
      component.selectTab.set('common');
      component.folders.createFolder();
      component.folders.createFolder('フォルダ1');

      component.folders.renameFolder('フォルダ1', '第1話');

      expect(component.folders.declaredFolderPaths()).toEqual(['第1話', '第1話/フォルダ2']);
    });

    function folderHeading(path: string): HTMLElement {
      const heading = document.createElement('div');
      heading.setAttribute('data-folder-dropzone', '');
      heading.setAttribute('data-folder-path', path);
      // Only a heading this panel drew counts as a target, so it has to live inside the host.
      fixture.nativeElement.append(heading);
      return heading;
    }

    function pointerAt(x: number, y: number): PointerEvent {
      return {
        button: 0,
        clientX: x,
        clientY: y,
        pointerId: 1,
        target: document.createElement('div'),
        currentTarget: { setPointerCapture: vi.fn(), releasePointerCapture: vi.fn() },
      } as unknown as PointerEvent;
    }

    function dragOnto(character: GameCharacter, dropTarget: HTMLElement | null): void {
      vi.spyOn(document, 'elementFromPoint').mockReturnValue(dropTarget);
      drag(component).down(pointerAt(0, 0), character);
      drag(component).move(pointerAt(40, 40));
      drag(component).up(pointerAt(40, 40));
    }

    it('moves a character dragged onto a folder into it', () => {
      const goblin = putInShared('ゴブリン');
      component.selectTab.set('common');

      dragOnto(goblin, folderHeading('第1話/洞窟'));

      expect(goblin.folderName).toBe('第1話/洞窟');
    });

    it('moves a character dropped anywhere in an open folder into it', () => {
      const goblin = putInShared('ゴブリン');
      component.selectTab.set('common');
      const folder = document.createElement('div');
      folder.setAttribute('data-folder-area', '');
      folder.setAttribute('data-folder-path', '第1話');
      const row = document.createElement('div');
      folder.append(row);
      fixture.nativeElement.append(folder);

      dragOnto(goblin, row);

      expect(goblin.folderName).toBe('第1話');
    });

    it('leaves a character dropped back in its own folder alone, without a sound', () => {
      const goblin = putInShared('ゴブリン');
      goblin.folderName = '第1話';
      component.selectTab.set('common');
      const update = vi.spyOn(TestBed.inject(GameObjectInventoryService), 'notifyInventoryUpdate');
      const sound = vi.spyOn(SoundEffect, 'play');

      dragOnto(goblin, folderHeading('第1話'));

      expect(goblin.folderName).toBe('第1話');
      expect(update).not.toHaveBeenCalled();
      expect(sound).not.toHaveBeenCalled();
    });

    it('takes a character dragged onto the unfiled heading out of its folder', () => {
      const goblin = putInShared('ゴブリン');
      goblin.folderName = '第1話';
      component.selectTab.set('common');

      dragOnto(goblin, folderHeading(''));

      expect(goblin.folderName).toBe('');
    });

    function tab(inventoryType: string): HTMLElement {
      const label = document.createElement('label');
      label.setAttribute('data-inventory-tab', inventoryType);
      fixture.nativeElement.append(label);
      return label;
    }

    it('gives every resource of the ticked characters a slider from the bar, and takes them all away', () => {
      const goblin = putInShared('ゴブリン');
      const village = putInShared('村長');
      const sliders = TestBed.inject(ResourceSliderService);
      const buttons = () =>
        [
          ...fixture.nativeElement.querySelectorAll('[data-testid="inventory-multi-resource-sliders"]'),
        ] as HTMLButtonElement[];
      component.selectTab.set('common');
      component.isMultiMove.set(true);
      component.multiMoveTargets.set(new Set([goblin.identifier]));
      fixture.detectChanges();
      expect(buttons().map((button) => button.textContent?.trim())).toEqual(['すべて出す', 'すべて隠す']);

      buttons()[0].click();

      expect(resourceElementsOf(goblin).every((element) => sliders.shows(element))).toBe(true);
      expect(resourceElementsOf(village).some((element) => sliders.shows(element))).toBe(false);
      expect(component.isMultiMove()).toBe(false);

      component.isMultiMove.set(true);
      component.multiMoveTargets.set(new Set([goblin.identifier]));
      fixture.detectChanges();
      buttons()[1].click();

      expect(resourceElementsOf(goblin).some((element) => sliders.shows(element))).toBe(false);
    });

    it('moves every ticked character to the place chosen from the menu', () => {
      const goblin = putInShared('ゴブリン');
      const village = putInShared('村長');
      const keeper = putInShared('番人');
      component.selectTab.set('common');
      component.multiMoveTargets.set(new Set([goblin.identifier, village.identifier]));

      component.multiMove('graveyard');

      expect([goblin.location.name, village.location.name, keeper.location.name]).toEqual([
        'graveyard',
        'graveyard',
        'common',
      ]);
    });

    it('moves a character let go over another tab to the place it shows', () => {
      const goblin = putInShared('ゴブリン');
      component.selectTab.set('common');

      dragOnto(goblin, tab('graveyard'));

      expect(goblin.location.name).toBe('graveyard');
    });

    it("moves a character let go over the personal tab to this seat's own place", () => {
      const goblin = putInShared('ゴブリン');
      component.selectTab.set('common');

      dragOnto(goblin, tab(PERSONAL_INVENTORY_TAB));

      expect(goblin.location.name).toBe(Network.instance.peerId);
    });

    it('moves the ticked selection along and lets it go from the selection', () => {
      const goblin = putInShared('ゴブリン');
      const village = putInShared('村長');
      const keeper = putInShared('番人');
      component.selectTab.set('common');
      component.isMultiMove.set(true);
      component.multiMoveTargets.set(new Set([goblin.identifier, village.identifier, keeper.identifier]));

      dragOnto(goblin, tab('table'));

      expect(goblin.location.name).toBe('table');
      expect(village.location.name).toBe('table');
      expect(keeper.location.name).toBe('table');
      expect(component.multiMoveTargets().size).toBe(0);
    });

    it('leaves a character dropped nowhere where it was', () => {
      const goblin = putInShared('ゴブリン');
      goblin.folderName = '第1話';
      component.selectTab.set('common');

      dragOnto(goblin, document.createElement('div'));

      expect(goblin.folderName).toBe('第1話');
    });

    it('carries the whole ticked selection along', () => {
      const goblin = putInShared('ゴブリン');
      const village = putInShared('村長');
      component.selectTab.set('common');
      component.isMultiMove.set(true);
      component.multiMoveTargets.set(new Set([goblin.identifier, village.identifier]));

      dragOnto(goblin, folderHeading('第1話'));

      expect(goblin.folderName).toBe('第1話');
      expect(village.folderName).toBe('第1話');
    });

    it('carries only what was grabbed when it is not part of the selection', () => {
      const goblin = putInShared('ゴブリン');
      const village = putInShared('村長');
      component.selectTab.set('common');
      component.isMultiMove.set(true);
      component.multiMoveTargets.set(new Set([village.identifier]));

      dragOnto(goblin, folderHeading('第1話'));

      expect(goblin.folderName).toBe('第1話');
      expect(village.folderName).toBe('');
    });

    it('refuses to file a character dragged on a tab that does not use folders', () => {
      const goblin = putOnTable('ゴブリン');

      dragOnto(goblin, folderHeading('第1話'));

      expect(goblin.folderName).toBe('');
    });

    describe('a piece in stealth', () => {
      const originalCursor = PeerCursor.myCursor;
      const names = () => component.filteredRows().map((row) => row.object.name);

      afterEach(() => {
        PeerCursor.myCursor = originalCursor;
      });

      it('drops off the table tab of a player who may not see it as it goes into stealth', async () => {
        PeerCursor.myCursor = { role: PeerRole.Player, identifier: 'pl-cursor', userId: 'p1' } as PeerCursor;
        const lurker = putOnTable('潜む者');
        putOnTable('村長');
        expect(names()).toContain('潜む者');

        lurker.stealth = '1';

        await vi.waitFor(() => expect(names()).toEqual(['村長']));
      });

      it('stays on the table tab of the game master', async () => {
        PeerCursor.myCursor = {
          role: PeerRole.GameMaster,
          identifier: 'gm-cursor',
          isGameMaster: true,
        } as PeerCursor;
        const lurker = putOnTable('潜む者');

        lurker.stealth = '1';
        await new Promise((resolve) => setTimeout(resolve));

        expect(names()).toContain('潜む者');
        fixture.detectChanges();
        expect(fixture.nativeElement.querySelector('[data-testid="inventory-stealth-mark"]')).not.toBeNull();
      });
    });

    describe('the pieces the inventory hides', () => {
      const originalCursor = PeerCursor.myCursor;

      function beGameMaster(): void {
        PeerCursor.myCursor = { role: PeerRole.GameMaster, identifier: 'gm-cursor' } as PeerCursor;
      }

      function bePlayer(): void {
        PeerCursor.myCursor = { role: PeerRole.Player, identifier: 'pl-cursor' } as PeerCursor;
      }

      function putHiddenOnTable(name: string): GameCharacter {
        const character = putOnTable(name);
        character.hideInventory = true;
        return character;
      }

      afterEach(() => {
        PeerCursor.myCursor = originalCursor;
      });

      it('lists no piece the table keeps from this reader, not even while moving several at once', () => {
        bePlayer();
        putOnTable('村長');
        putOnTable('闇の魔物');
        vi.spyOn(TestBed.inject(VisionService), 'mayBeListed').mockImplementation(
          (character) => character.name !== '闇の魔物'
        );

        expect(component.filteredRows().map((row) => row.object.name)).toEqual(['村長']);

        component.isMultiMove.set(true);
        expect(component.filteredRows().map((row) => row.object.name)).toEqual(['村長']);
      });

      it('keeps every piece until the master filters', () => {
        beGameMaster();
        putOnTable('村長');
        putHiddenOnTable('伏せた敵');

        expect(component.filteredRows()).toHaveLength(2);
        expect(component.isHiddenFiltered()).toBe(false);
      });

      it('narrows the list to what is hidden', () => {
        beGameMaster();
        putOnTable('村長');
        putHiddenOnTable('伏せた敵');
        component.hiddenFilter.set('only');

        expect(component.filteredRows().map((row) => row.object.name)).toEqual(['伏せた敵']);
        expect(component.isHiddenFiltered()).toBe(true);
      });

      it('drops what is hidden from the list', () => {
        beGameMaster();
        putOnTable('村長');
        putHiddenOnTable('伏せた敵');
        component.hiddenFilter.set('exclude');

        expect(component.filteredRows().map((row) => row.object.name)).toEqual(['村長']);
      });

      it('narrows on the search as well as on what is hidden', () => {
        beGameMaster();
        putHiddenOnTable('伏せた敵');
        putHiddenOnTable('伏せた罠');
        component.hiddenFilter.set('only');
        component.searchQuery.set('罠');

        expect(component.filteredRows().map((row) => row.object.name)).toEqual(['伏せた罠']);
      });

      it('leaves a player the whole list, whatever the filter is set to', () => {
        bePlayer();
        putOnTable('村長');
        component.hiddenFilter.set('only');

        expect(component.activeHiddenFilter()).toBe('all');
        expect(component.filteredRows().map((row) => row.object.name)).toEqual(['村長']);
      });

      it('darkens a hidden piece and lifts it again on request', () => {
        beGameMaster();
        const hidden = putHiddenOnTable('伏せた敵');
        const shown = putOnTable('村長');

        expect(component.isHiddenRowDimmed(hidden)).toBe(true);
        expect(component.isHiddenRowDimmed(shown)).toBe(false);

        component.toggleHiddenDisplay();

        expect(component.hiddenDisplay()).toBe('full');
        expect(component.isHiddenRowDimmed(hidden)).toBe(false);
      });
    });

    describe('reading the cast as a table', () => {
      afterEach(() => {
        TestBed.inject(StatusAilmentService).save([]);
        StatusAilmentCatalog.forget();
      });

      function tableRows(): HTMLElement[] {
        return [...fixture.nativeElement.querySelectorAll('[data-testid="inventory-table-row"]')];
      }

      function orderShown(row: HTMLElement): string {
        return (row.querySelector('td')?.textContent ?? '').replace('play_arrow', '').trim();
      }

      function setAbility(character: GameCharacter, value: number): void {
        DataElement.findElementByReference(character.rootDataElement!, '敏捷度')!.value = value;
      }

      it('draws one row a piece, with a column for each display item', () => {
        putOnTable('ゴブリン');
        putOnTable('オーク');
        TestBed.inject(GameObjectInventoryService).tableDataTag = 'HP MP';
        component.setViewMode('table');
        fixture.detectChanges();

        expect(component.inventoryTable().columns.map((column) => column.name)).toEqual(['HP', 'MP']);
        expect(tableRows()).toHaveLength(2);
      });

      it('writes a resource in the colour the theme chose, not one of its own', () => {
        putOnTable('ゴブリン');
        TestBed.inject(GameObjectInventoryService).tableDataTag = 'HP';
        component.setViewMode('table');
        fixture.detectChanges();

        const value = tableRows()[0].querySelector('input[name="table-current-value"]') as HTMLElement;
        expect(value).toBeTruthy();
        // Nothing written on the element itself: a colour written here would be written over the
        // theme's, and a dark theme would be handed a grey meant for a pale one.
        expect(value.style.color).toBe('');
      });

      it('still writes a sanity that has fallen in its warning colour', () => {
        const haunted = putOnTable('探索者');
        haunted.detailDataElement!.appendChild(
          DataElement.create('SAN', 100, { type: DataElementType.NUMBER_RESOURCE, currentValue: 40 })
        );
        TestBed.inject(GameObjectInventoryService).tableDataTag = 'SAN';
        component.setViewMode('table');
        fixture.detectChanges();

        const value = tableRows()[0].querySelector('input[name="table-current-value"]') as HTMLElement;
        expect(value.style.color).not.toBe('');
      });

      it('shows an alias as a column, and sets every item behind it when the column is typed in', async () => {
        const piece = putOnTable('二つ持ち');
        const speeds = [10, 12].map((current, at) => {
          const group = DataElement.create(at === 0 ? '基本' : '戦闘', '');
          const speed = DataElement.create('行動値', 20, {
            type: DataElementType.NUMBER_RESOURCE,
            currentValue: current,
          });
          piece.detailDataElement!.appendChild(group);
          group.appendChild(speed);
          return speed;
        });
        DataSummarySetting.instance.aliases = [{ name: '行動値', candidates: ['基本/行動値', '戦闘/行動値'] }];
        TestBed.inject(GameObjectInventoryService).tableDataTag = '行動値';
        component.setViewMode('table');
        fixture.detectChanges();
        await fixture.whenStable();

        const input = tableRows()[0].querySelector('input[name="table-current-value"]') as HTMLInputElement;
        expect(input.value).toBe('10');
        input.value = '15';
        input.dispatchEvent(new Event('input'));

        expect(speeds.map((speed) => Number(speed.currentValue))).toEqual([15, 15]);
      });

      it('gives the heading and every row the same columns', () => {
        // The heading and the rows have to agree on where a column starts, which they cannot do
        // while each row is a grid of its own, sizing its columns to whatever it happens to hold.
        putOnTable('ゴブリン');
        putOnTable('オーク');
        TestBed.inject(GameObjectInventoryService).tableDataTag = 'HP MP 敏捷度';
        component.setViewMode('table');
        fixture.detectChanges();

        const headings = fixture.nativeElement.querySelectorAll('thead th');
        // The marker, the name (which the picture shares), and one for each display item.
        expect(headings).toHaveLength(2 + 3);
        expect((headings[1] as HTMLTableCellElement).colSpan).toBe(2);
        for (const row of tableRows()) {
          expect(row.querySelectorAll('td')).toHaveLength(3 + 3);
          expect(row.closest('table')).toBe(headings[0].closest('table'));
        }
      });

      it('numbers the rows down the left, letting a tie share a number', () => {
        const knight = putOnTable('騎士');
        putOnTable('斥候');
        putOnTable('盗賊');
        const goblin = putOnTable('ゴブリン');
        setAbility(knight, 32);
        setAbility(goblin, 6);
        const inventory = TestBed.inject(GameObjectInventoryService);
        inventory.sortTag = '敏捷度';
        inventory.tableDataTag = 'HP';
        component.setViewMode('table');
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('thead th')?.textContent?.trim()).toBe('順番');
        // The quickest first, the two of a speed together, the slowest last.
        expect(component.inventoryTable().rows.map((row) => row.order)).toEqual([1, 2, 2, 3]);
        expect(tableRows().map((row) => orderShown(row))).toEqual(['1', '2', '2', '3']);
      });

      it('offers a box to tick while several are being worked on', () => {
        const goblin = putOnTable('ゴブリン');
        TestBed.inject(GameObjectInventoryService).tableDataTag = 'HP';
        component.setViewMode('table');
        fixture.detectChanges();

        expect(tableRows()[0].querySelector('input[type="checkbox"]')).toBeNull();

        component.isMultiMove.set(true);
        fixture.detectChanges();

        const box = tableRows()[0].querySelector('input[type="checkbox"]') as HTMLInputElement;
        expect(box).toBeTruthy();
        // The heading keeps a cell of its own for the column the box stands in.
        expect(fixture.nativeElement.querySelectorAll('thead th')).toHaveLength(3 + 1);

        box.checked = true;
        box.dispatchEvent(new Event('change'));

        expect([...component.multiMoveTargets()]).toEqual([goblin.identifier]);
      });

      it('lines the value boxes up with the heading, whatever kind of field they are', () => {
        putOnTable('ゴブリン');
        TestBed.inject(GameObjectInventoryService).tableDataTag = 'HP 敏捷度';
        component.setViewMode('table');
        fixture.detectChanges();

        const boxes = [...(fixture.nativeElement as HTMLElement).querySelectorAll('tbody input')].filter(
          (input) => (input as HTMLInputElement).type !== 'checkbox'
        );
        expect(boxes.length).toBeGreaterThanOrEqual(2);
        for (const box of boxes) {
          expect(box.className).toContain('text-center');
          expect(box.className).toContain('w-16');
          expect(box.className).not.toContain('text-right');
        }
      });

      it('works the columns out from the pieces when the room has named none', () => {
        // The sample sheet marks its two pools to show on the piece, so those lead.
        putOnTable('ゴブリン');
        TestBed.inject(GameObjectInventoryService).tableDataTag = '';
        component.setViewMode('table');
        fixture.detectChanges();

        expect(tableRows()).toHaveLength(1);
        expect(
          component
            .inventoryTable()
            .columns.map((column) => column.name)
            .slice(0, 2)
        ).toEqual(['HP', 'MP']);
      });

      it('says so when there is nothing to make columns of', () => {
        TestBed.inject(GameObjectInventoryService).tableDataTag = '';
        component.setViewMode('table');
        fixture.detectChanges();

        expect(tableRows()).toHaveLength(0);
        expect(fixture.nativeElement.textContent).toContain('表示項目');
      });

      it('lets a guest read the cells, but neither type into them nor tick them', () => {
        const goblin = putOnTable('ゴブリン');
        goblin.detailDataElement!.appendChild(DataElement.create('転倒', 0, { type: DataElementType.CHECK }));
        goblin.detailDataElement!.appendChild(DataElement.create('職業', '剣士', {}));
        const ailments = TestBed.inject(StatusAilmentService);
        ailments.save([]);
        ailments.add('毒');
        TestBed.inject(GameObjectInventoryService).tableDataTag = 'HP 転倒 職業 毒';
        PeerCursor.myCursor = { role: PeerRole.Guest, identifier: 'guest-cursor' } as PeerCursor;
        component.setViewMode('table');
        fixture.detectChanges();
        const row = tableRows()[0];
        const typed = Array.from(row.querySelectorAll<HTMLInputElement>('input:not([type="checkbox"])'));
        const ticks = Array.from(row.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));

        expect(typed.map((input) => input.name)).toEqual(['table-current-value', 'table-value']);
        expect(typed.every((input) => input.readOnly)).toBe(true);
        expect(ticks).toHaveLength(2);
        expect(ticks.every((tick) => tick.disabled)).toBe(true);
      });

      it('puts a registered state on a piece when its box is ticked', () => {
        const goblin = putOnTable('ゴブリン');
        const ailments = TestBed.inject(StatusAilmentService);
        ailments.save([]);
        ailments.add('毒');
        TestBed.inject(GameObjectInventoryService).tableDataTag = '毒';
        component.setViewMode('table');
        fixture.detectChanges();

        const box = tableRows()[0].querySelector('input[type="checkbox"]') as HTMLInputElement;
        box.checked = true;
        box.dispatchEvent(new Event('change'));

        expect(ailments.isOn(goblin, '毒')).toBe(true);

        box.checked = false;
        box.dispatchEvent(new Event('change'));

        expect(ailments.isOn(goblin, '毒')).toBe(false);
      });
    });

    it('keeps a button for making a folder beside the list it makes one in', () => {
      // The search has a panel of its own, so this button stands beside the list instead.
      putInShared('ゴブリン');
      component.selectTab.set('common');
      fixture.detectChanges();

      const icons = [...fixture.nativeElement.querySelectorAll('.material-icons')].map((icon) => icon.textContent);
      expect(icons).toContain('create_new_folder');
    });

    it('offers no folder on a tab that keeps none', () => {
      putOnTable('ゴブリン');
      component.selectTab.set('table');
      fixture.detectChanges();

      const icons = [...fixture.nativeElement.querySelectorAll('.material-icons')].map((icon) => icon.textContent);
      expect(icons).not.toContain('create_new_folder');
    });

    it('offers no folder on the graveyard tab either', () => {
      GameCharacter.create('倒れた兵', 1, '').setLocation('graveyard');
      component.selectTab.set('graveyard');
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('button[title="新しいフォルダ"]')).toBeNull();
    });

    it('offers to empty the graveyard on that tab alone', () => {
      GameCharacter.create('倒れた兵', 1, '').setLocation('graveyard');
      const sweeper = () =>
        [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find((button) =>
          button.textContent?.includes('墓場を空にする')
        );
      component.selectTab.set('table');
      fixture.detectChanges();
      expect(sweeper()).toBeUndefined();

      component.selectTab.set('graveyard');
      fixture.detectChanges();

      expect(sweeper()?.disabled).toBe(false);
    });

    describe('a second window on the same table', () => {
      let closePanelLayer: (() => void) | null = null;
      let other: ComponentFixture<GameObjectInventoryComponent> | null = null;

      afterEach(() => {
        other?.destroy();
        other = null;
        closePanelLayer?.();
        closePanelLayer = null;
        localStorage.removeItem('ui-inventory-view');
      });

      it('is read its own way, and narrowed on its own', () => {
        putOnTable('ゴブリン');
        other = TestBed.createComponent(GameObjectInventoryComponent);
        fixture.detectChanges();
        other.detectChanges();

        component.setViewMode('table');
        component.searchQuery.set('ゴブリン');

        expect(other.componentInstance.viewMode()).toBe('rich');
        expect(other.componentInstance.searchQuery()).toBe('');
      });

      it('opens the settings window from its button, and puts it away with a second press', () => {
        closePanelLayer = installPanelLayer();
        fixture.detectChanges();
        const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(
          'button[title="表示設定"]'
        )!;

        button.click();
        expect(component.isEdit()).toBe(true);
        expect(document.querySelector('inventory-filter-panel')).not.toBeNull();

        button.click();

        expect(component.isEdit()).toBe(false);
        expect(document.querySelector('inventory-filter-panel')).toBeNull();
      });

      it('takes the settings window off the first when it opens its own', () => {
        closePanelLayer = installPanelLayer();
        other = TestBed.createComponent(GameObjectInventoryComponent);
        fixture.detectChanges();
        other.detectChanges();

        component.toggleEdit();
        expect(component.isEdit()).toBe(true);

        other.componentInstance.toggleEdit();

        expect(other.componentInstance.isEdit()).toBe(true);
        expect(component.isEdit()).toBe(false);
      });
    });

    describe('the strips above the list', () => {
      function strips(): string {
        return fixture.nativeElement.textContent ?? '';
      }

      function viewPreference(): InventoryViewPreferenceService {
        return fixture.debugElement.injector.get(InventoryViewPreferenceService);
      }

      afterEach(() => localStorage.removeItem('ui-inventory-parts'));

      it('shows them all until one is put away', () => {
        putOnTable('ゴブリン');
        fixture.detectChanges();

        expect(strips()).toContain('テーブル');
      });

      it('closes the space up when one is put away', () => {
        putOnTable('ゴブリン');
        fixture.detectChanges();
        const before = fixture.nativeElement.querySelectorAll('div').length;

        viewPreference().setShown('tabs', false);
        fixture.detectChanges();

        expect(strips()).not.toContain('テーブル');
        expect(fixture.nativeElement.querySelectorAll('div').length).toBeLessThan(before);
      });

      it('holds the round buttons to a width a hand can aim at, over on the right', () => {
        fixture.detectChanges();

        const buttons = [...fixture.nativeElement.querySelectorAll('button')].filter((button: HTMLElement) =>
          ['前へ', '次へ'].some((label) => button.textContent?.includes(label))
        );

        expect(buttons).toHaveLength(2);
        for (const button of buttons) expect(button.classList.contains('max-w-40')).toBe(true);
        expect(buttons[0].classList.contains('ml-auto')).toBe(true);
      });

      it('keeps a way into the settings, which goes with the tabs', () => {
        viewPreference().setShown('tabs', false);
        fixture.detectChanges();

        const settings = TestBed.inject(PanelService)
          .headerControls()
          .find((control) => control.icon === 'tune');
        expect(settings).toBeTruthy();
      });

      describe('the round strip waiting for a round to begin', () => {
        const roundButtons = () =>
          [...fixture.nativeElement.querySelectorAll('button')].filter((button: HTMLElement) =>
            ['前へ', '次へ'].some((label) => button.textContent?.includes(label))
          );
        const begin = () => fixture.nativeElement.querySelector('[data-testid="inventory-begin-round"]');

        afterEach(() => {
          localStorage.removeItem('ui-inventory-round-in-play');
          TurnState.instance.round = 0;
          vi.restoreAllMocks();
        });

        it('stands as it always has until the reader asks it to wait', () => {
          fixture.detectChanges();

          expect(roundButtons()).toHaveLength(2);
          expect(begin()).toBeNull();
        });

        it('gives way to a button beside the tabs before a round, which begins one', () => {
          const next = vi.spyOn(TestBed.inject(TurnOrderService), 'next').mockImplementation(() => {});
          viewPreference().setRoundInPlay(true);
          fixture.detectChanges();

          expect(roundButtons()).toHaveLength(0);
          (begin() as HTMLButtonElement).click();
          expect(next).toHaveBeenCalled();
        });

        it('comes back once a round has begun', async () => {
          TurnState.instance.round = 2;
          await Promise.resolve();
          viewPreference().setRoundInPlay(true);
          fixture.detectChanges();

          expect(roundButtons()).toHaveLength(2);
          expect(begin()).toBeNull();
        });

        it('stands as it always has while the tabs are put away, as there would be nowhere for the button', () => {
          viewPreference().setRoundInPlay(true);
          viewPreference().setShown('tabs', false);
          fixture.detectChanges();

          expect(roundButtons()).toHaveLength(2);
        });
      });

      describe('the search box above the list', () => {
        const searchBar = () => fixture.nativeElement.querySelector('[data-testid="inventory-search-bar"]');

        afterEach(() => {
          localStorage.removeItem('ui-inventory-search-bar');
          component.clearSearch();
        });

        it('is not there until the reader asks for it', () => {
          putOnTable('ゴブリン');
          fixture.detectChanges();

          expect(searchBar()).toBeNull();
        });

        it('narrows the list as the one in the settings does, once asked for', async () => {
          putOnTable('ゴブリン');
          putOnTable('村長');
          viewPreference().setSearchBar(true);
          fixture.detectChanges();

          const input = searchBar().querySelector('input') as HTMLInputElement;
          input.value = '村長';
          input.dispatchEvent(new Event('input'));
          fixture.detectChanges();
          await fixture.whenStable();

          expect(component.searchQuery()).toBe('村長');
          expect(component.filteredRows().map((row) => row.object.name)).toEqual(['村長']);
          expect(searchBar().textContent).toContain('1 / 2');
        });

        describe('brought up by Ctrl+F', () => {
          function controlF(): KeyboardEvent {
            const event = new KeyboardEvent('keydown', {
              key: 'f',
              code: 'KeyF',
              ctrlKey: true,
              bubbles: true,
              cancelable: true,
            });
            (fixture.nativeElement as HTMLElement).dispatchEvent(event);
            return event;
          }

          beforeEach(() => {
            document.body.appendChild(fixture.nativeElement);
            putOnTable('ゴブリン');
            putOnTable('村長');
            fixture.detectChanges();
          });

          afterEach(() => (fixture.nativeElement as HTMLElement).remove());

          it('stands with the caret in it while the settings put it away, in place of the browser’s find', async () => {
            const event = controlF();
            await fixture.whenStable();

            expect(event.defaultPrevented).toBe(true);
            expect(searchBar()).not.toBeNull();
            expect(document.activeElement).toBe(searchBar().querySelector('input'));
          });

          it('goes again once it is left empty, and stays while something is typed in it', async () => {
            controlF();
            await fixture.whenStable();
            const input = searchBar().querySelector('input') as HTMLInputElement;
            input.value = '村長';
            input.dispatchEvent(new Event('input'));
            input.dispatchEvent(new Event('blur'));
            await fixture.whenStable();
            expect(searchBar()).not.toBeNull();

            component.clearSearch();
            await fixture.whenStable();
            expect(searchBar()).toBeNull();

            controlF();
            await fixture.whenStable();
            searchBar().querySelector('input').dispatchEvent(new Event('blur'));
            await fixture.whenStable();
            expect(searchBar()).toBeNull();
          });

          it('puts the caret in the box the settings keep up, which stays when left', async () => {
            viewPreference().setSearchBar(true);
            fixture.detectChanges();

            controlF();
            await fixture.whenStable();
            const input = searchBar().querySelector('input') as HTMLInputElement;
            expect(document.activeElement).toBe(input);

            input.dispatchEvent(new Event('blur'));
            await fixture.whenStable();
            expect(searchBar()).not.toBeNull();
          });
        });
      });
    });

    describe('what is on a piece', () => {
      function badges(): HTMLElement[] {
        return [...fixture.nativeElement.querySelectorAll('[data-testid="inventory-buff-badge"]')];
      }

      it('shows a mark beside the name for each one', () => {
        const goblin = putOnTable('ゴブリン');
        goblin.addBuffDataElement();
        goblin.buffs.addRound('毒', '毎ラウンド HP-2', 3, { icon: '☠️', color: 'green', timing: 'roundEnd' });
        fixture.detectChanges();

        expect(badges()).toHaveLength(1);
        expect(badges()[0].textContent?.trim()).toBe('☠️');
        expect(badges()[0].getAttribute('title')).toContain('毒');
      });

      it('shows nothing for a piece nothing has been done to', () => {
        putOnTable('村長');
        fixture.detectChanges();

        expect(badges()).toHaveLength(0);
      });

      it('counts the rest rather than growing the row', () => {
        const goblin = putOnTable('ゴブリン');
        goblin.addBuffDataElement();
        for (const name of ['毒', '麻痺', '出血', '恐怖', '暗闇', '沈黙', '鈍足', '混乱']) {
          goblin.buffs.addRound(name, '', 3);
        }
        fixture.detectChanges();

        expect(badges()).toHaveLength(6);
        expect(fixture.nativeElement.textContent).toContain('+2');
      });

      it('draws a resource gauge from its numbers alone, whatever its value says', () => {
        const goblin = putOnTable('ゴブリン');
        DataElement.findElementByReference(goblin.rootDataElement!, 'HP')!.value = '10;color:red';
        TestBed.inject(GameObjectInventoryService).dataTag = 'HP';
        fixture.detectChanges();

        const gauge = fixture.nativeElement.querySelector(
          'input[type="range"][name="data-current-value"]'
        ) as HTMLInputElement;
        expect(gauge).toBeTruthy();
        expect(gauge.style.getPropertyValue('--max')).toBe('100');
        expect(gauge.style.color).toBe('');
      });

      it('shows the display items of a piece on the personal tab too', () => {
        const mine = putOnTable('相棒');
        mine.setLocation(Network.instance.peerId);
        TestBed.inject(GameObjectInventoryService).dataTag = 'HP';
        component.selectTab.set(PERSONAL_INVENTORY_TAB);
        fixture.detectChanges();

        expect(component.getInventoryTags(mine).map((element) => element?.name)).toEqual(['HP']);
        expect(fixture.nativeElement.querySelector('input[type="range"][name="data-current-value"]')).toBeTruthy();
      });

      it('finds the display items of a row for that piece alone, leaving the rest of the cast unread', () => {
        const goblin = putOnTable('ゴブリン');
        putOnTable('村長');
        TestBed.inject(GameObjectInventoryService).dataTag = 'HP';
        const inventory = TestBed.inject(GameObjectInventoryService).tableInventory;
        const everyone = vi.spyOn(inventory, 'dataElementMap', 'get');

        expect(component.getInventoryTags(goblin).map((element) => element?.name)).toEqual(['HP']);
        expect(everyone).not.toHaveBeenCalled();
      });

      it('writes the maximum beside the value of a resource', () => {
        const goblin = putOnTable('ゴブリン');
        const hp = DataElement.findElementByReference(goblin.rootDataElement!, 'HP')!;
        hp.value = 30;
        hp.currentValue = 25;
        TestBed.inject(GameObjectInventoryService).dataTag = 'HP';
        fixture.detectChanges();

        const max = fixture.nativeElement.querySelector('[data-testid="inventory-resource-max"]') as HTMLElement;
        expect(max.textContent?.trim()).toBe('/ 30');
      });

      it('writes no maximum for a resource whose maximum is left empty, rather than a maximum of nought', () => {
        const goblin = putOnTable('ゴブリン');
        DataElement.findElementByReference(goblin.rootDataElement!, 'HP')!.value = '';
        TestBed.inject(GameObjectInventoryService).dataTag = 'HP';
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('[data-testid="inventory-resource-max"]')).toBeNull();
      });

      it("lets a press on a row not yet picked pick it, not set its gauge, and the picked row's gauge be set", () => {
        const goblin = putOnTable('ゴブリン');
        TestBed.inject(GameObjectInventoryService).dataTag = 'HP';
        fixture.detectChanges();
        const gauge = () =>
          fixture.nativeElement.querySelector('input[type="range"][name="data-current-value"]') as HTMLInputElement;

        expect(gauge().classList).toContain('pointer-events-none');

        component.selectGameObject(goblin);
        TestBed.tick();
        fixture.detectChanges();

        expect(gauge().classList).not.toContain('pointer-events-none');
      });

      describe('folded down until picked', () => {
        const row = () => fixture.nativeElement.querySelector('[data-testid="inventory-item"]') as HTMLElement;
        const meters = (): HTMLElement[] => [
          ...fixture.nativeElement.querySelectorAll('[data-testid="inventory-resource-meter"]'),
        ];
        const gauge = () => fixture.nativeElement.querySelector('input[type="range"][name="data-current-value"]');
        const fold = () => fixture.debugElement.injector.get(InventoryViewPreferenceService).setCompact(true);

        function goblinWithHp(value: number | string, current: number): GameCharacter {
          const goblin = putOnTable('ゴブリン');
          const hp = DataElement.findElementByReference(goblin.rootDataElement!, 'HP')!;
          hp.value = value;
          hp.currentValue = current;
          return goblin;
        }

        afterEach(() => localStorage.removeItem('ui-inventory-compact'));

        it('opens every row out as it always has until the reader asks', () => {
          goblinWithHp(30, 25);
          TestBed.inject(GameObjectInventoryService).dataTag = 'HP';
          fixture.detectChanges();

          expect(row().hasAttribute('data-folded')).toBe(false);
          expect(gauge()).toBeTruthy();
          expect(meters()).toHaveLength(0);
        });

        it('folds a row not picked down to a thin gauge for each number resource, which cannot be set', () => {
          goblinWithHp(30, 15);
          TestBed.inject(GameObjectInventoryService).dataTag = 'HP MP';
          fold();
          fixture.detectChanges();

          expect(row().hasAttribute('data-folded')).toBe(true);
          expect(gauge()).toBeNull();
          expect(meters()).toHaveLength(2);
          expect(meters()[0].textContent).toContain('HP');
          expect(meters()[0].textContent).toContain('15/30');
          expect((meters()[0].querySelector('[aria-hidden] > span') as HTMLElement).style.width).toBe('50%');
        });

        it('follows a resource changed after the row was drawn', async () => {
          const goblin = goblinWithHp(30, 15);
          TestBed.inject(GameObjectInventoryService).dataTag = 'HP';
          fold();
          fixture.detectChanges();
          expect(meters()[0].textContent).toContain('15/30');

          DataElement.findElementByReference(goblin.rootDataElement!, 'HP')!.currentValue = 9;

          await vi.waitFor(() => {
            fixture.detectChanges();
            expect(meters()[0].textContent).toContain('9/30');
          });
        });

        it('opens the picked row out to its gauges', () => {
          const goblin = goblinWithHp(30, 25);
          TestBed.inject(GameObjectInventoryService).dataTag = 'HP';
          fold();
          fixture.detectChanges();

          component.selectGameObject(goblin);
          TestBed.tick();
          fixture.detectChanges();

          expect(row().hasAttribute('data-folded')).toBe(false);
          expect(gauge()).toBeTruthy();
          expect(meters()).toHaveLength(0);
        });

        it('shows the value alone for a resource whose maximum is left empty, rather than an empty gauge', () => {
          goblinWithHp('', 25);
          TestBed.inject(GameObjectInventoryService).dataTag = 'HP';
          fold();
          fixture.detectChanges();

          expect(meters()).toHaveLength(1);
          expect(meters()[0].textContent?.trim()).toBe('HP25');
          expect(meters()[0].querySelector('[aria-hidden]')).toBeNull();
        });

        it('leaves only the name for a piece showing no number resource', () => {
          goblinWithHp(30, 25);
          TestBed.inject(GameObjectInventoryService).dataTag = '敏捷度';
          fixture.detectChanges();
          expect(row().querySelector('input[name="data-value"]')).toBeTruthy();

          fold();
          fixture.detectChanges();

          expect(row().hasAttribute('data-folded')).toBe(true);
          expect(meters()).toHaveLength(0);
          expect(row().querySelector('input[name="data-value"]')).toBeNull();
        });
      });
    });

    describe('the ways of reading it', () => {
      it('puts one button in the panel bar, wearing the way being read', () => {
        fixture.detectChanges();

        expect(
          TestBed.inject(PanelService)
            .headerControls()
            .map((control) => control.icon)
        ).toEqual(['view_agenda', 'tune']);

        component.setViewMode('table');
        fixture.detectChanges();

        expect(
          TestBed.inject(PanelService)
            .headerControls()
            .map((control) => control.icon)
        ).toEqual(['table_rows', 'opacity', 'tune']);
      });

      it('leaves nothing painting over the slab once the box is off', () => {
        putOnTable('ゴブリン');
        TestBed.inject(GameObjectInventoryService).tableDataTag = 'HP';
        component.setViewMode('table');
        fixture.detectChanges();

        const tabs = fixture.nativeElement.querySelector('form[name="game-object-inventory"]')
          ?.parentElement as HTMLElement;
        const heading = fixture.nativeElement.querySelector('thead th') as HTMLElement;
        expect(tabs.className).not.toContain('bg-transparent');

        TestBed.inject(PanelService).isGhost.set(true);
        fixture.detectChanges();

        // The strips sit on the ground the content carries; the heading keeps one of its own,
        // or the rows would scroll through it.
        expect(tabs.className).toContain('bg-transparent');
        expect(heading.closest('table')?.className).toContain('[&_thead_th]:bg-ui-ghost-header');
      });

      it('takes the floating ground from the theme rather than a fixed black', () => {
        putOnTable('ゴブリン');
        TestBed.inject(GameObjectInventoryService).tableDataTag = 'HP';
        component.setViewMode('table');
        TestBed.inject(PanelService).isGhost.set(true);
        fixture.detectChanges();

        const content = fixture.nativeElement.querySelector('[data-testid="inventory-content"]') as HTMLElement;
        const table = fixture.nativeElement.querySelector('thead th')?.closest('table') as HTMLElement;

        expect(content.className).toContain('bg-ui-ghost');
        expect(content.className).not.toContain('bg-black');
        expect(table.className).not.toContain('bg-black');
      });

      it('asks the frame for the size the whole list needs', () => {
        putOnTable('ゴブリン');
        TestBed.inject(GameObjectInventoryService).tableDataTag = 'HP';
        component.setViewMode('table');
        fixture.detectChanges();
        const asked: ({ width: number; height: number } | null)[] = [];
        TestBed.inject(PanelService).resizeRequest$.subscribe((size) => asked.push(size));

        // A window somebody has to scroll defeats the point of floating it over the map.
        component.fitToContent();

        expect(asked).toHaveLength(1);
        expect(asked[0]).toMatchObject({ width: expect.any(Number), height: expect.any(Number) });
      });

      it('gives the size back when the box goes on again', () => {
        component.setViewMode('table');
        fixture.detectChanges();
        const ghostControl = () =>
          TestBed.inject(PanelService)
            .headerControls()
            .find((control) => control.icon === 'opacity')!;
        ghostControl().press();
        fixture.detectChanges();
        const asked: ({ width: number; height: number } | null)[] = [];
        TestBed.inject(PanelService).resizeRequest$.subscribe((size) => asked.push(size));

        ghostControl().press();

        expect(asked).toEqual([null]);
      });

      it('offers the box off only for the table, and puts it back on the way out', () => {
        fixture.detectChanges();
        const ghostControl = () =>
          TestBed.inject(PanelService)
            .headerControls()
            .find((control) => control.icon === 'opacity');

        expect(ghostControl()).toBeUndefined();

        component.setViewMode('table');
        fixture.detectChanges();
        ghostControl()!.press();

        expect(TestBed.inject(PanelService).isGhost()).toBe(true);

        component.setViewMode('rich');

        // A column of gauges over the map with nothing behind it reads as nothing at all.
        expect(TestBed.inject(PanelService).isGhost()).toBe(false);
      });

      it('walks round the ways of reading it and back again', () => {
        fixture.detectChanges();
        const asked: boolean[] = [];
        TestBed.inject(PanelService).shrinkRequest$.subscribe((shrunk) => asked.push(shrunk));

        TestBed.inject(PanelService).headerControls()[0].press();
        expect(component.viewMode()).toBe('table');

        fixture.detectChanges();
        TestBed.inject(PanelService).headerControls()[0].press();

        // The turn order is the panel shrunk to it, which is the frame's own doing.
        expect(asked).toEqual([false, true]);
      });

      it('stays on its list when folded to its bar, the turn order being a way of showing it apart from that', () => {
        fixture.detectChanges();

        standShrunk(TestBed.inject(PanelService), false, true);
        expect(TestBed.inject(PanelService).isMinimized()).toBe(true);

        expect(component.isRoundView()).toBe(false);

        standShrunk(TestBed.inject(PanelService), true, true);

        expect(component.isRoundView()).toBe(true);
      });

      it('asks the frame to shrink rather than shrinking itself', () => {
        fixture.detectChanges();
        const asked: boolean[] = [];
        TestBed.inject(PanelService).shrinkRequest$.subscribe((shrunk) => asked.push(shrunk));

        component.setViewMode('round');
        component.setViewMode('rich');

        expect(asked).toEqual([true, false]);
        expect(component.viewMode()).toBe('rich');
      });

      it('passes the turn order over on a phone, where a panel has nothing to shrink to', () => {
        const viewport = TestBed.inject(ViewportService) as unknown as {
          _isCompact: { set(value: boolean): void };
        };
        viewport._isCompact.set(true);
        fixture.detectChanges();

        component.setViewMode('round');

        expect(component.viewMode()).toBe('rich');
        viewport._isCompact.set(false);
      });
    });

    describe('working on several at once', () => {
      function actions(): HTMLButtonElement[] {
        return [...fixture.nativeElement.querySelectorAll('button')].filter((button) =>
          ['共有', '個人', '墓場', 'フォルダ'].some((label) => button.textContent?.trim().includes(label))
        );
      }

      it('offers nothing to do until something is picked', () => {
        putOnTable('ゴブリン');
        component.isMultiMove.set(true);
        fixture.detectChanges();

        // Moving nowhere would close the bar and play a sound, which reads as a move that
        // happened.
        expect(actions().length).toBeGreaterThan(0);
        for (const action of actions()) expect(action.disabled).toBe(true);
      });

      it('offers them once something is picked', () => {
        const goblin = putOnTable('ゴブリン');
        component.isMultiMove.set(true);
        component.multiMoveTargets.set(new Set([goblin.identifier]));
        fixture.detectChanges();

        for (const action of actions()) expect(action.disabled).toBe(false);
      });

      /** The button of the bar whose words are exactly the label. */
      function buttonNamed(label: string): HTMLButtonElement | undefined {
        return [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')].find(
          (button) => button.textContent?.trim() === label
        );
      }

      it('starts from its button in the bar above the list, and stops with the close button, dropping the picks', () => {
        const goblin = putOnTable('ゴブリン');
        fixture.detectChanges();

        (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[title="一括移動"]')!.click();
        fixture.detectChanges();
        component.multiMoveTargets.set(new Set([goblin.identifier]));
        expect(component.isMultiMove()).toBe(true);
        expect(actions().length).toBeGreaterThan(0);

        (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button[title="キャンセル"]')!.click();
        fixture.detectChanges();

        expect(component.isMultiMove()).toBe(false);
        expect(component.multiMoveTargets().size).toBe(0);
        expect(actions()).toHaveLength(0);
      });

      it('picks the whole tab with "select all", which then lets them all go again', () => {
        putOnTable('ゴブリン');
        putOnTable('村長');
        component.selectTab.set('table');
        component.isMultiMove.set(true);
        fixture.detectChanges();

        buttonNamed('全選択')!.click();
        fixture.detectChanges();
        expect(component.multiMoveTargets().size).toBe(2);
        expect(buttonNamed('全選択')).toBeUndefined();

        buttonNamed('全解除')!.click();
        fixture.detectChanges();

        expect(component.multiMoveTargets().size).toBe(0);
        expect(buttonNamed('全選択')).toBeDefined();
      });

      it('hides the picked pieces from the list, or shows them, from buttons on the table tab alone', () => {
        const goblin = putOnTable('ゴブリン');
        const keeper = putInShared('番人');
        component.isMultiMove.set(true);
        const hiders = () =>
          ['インベントリで非表示', 'インベントリで表示'].map((title) =>
            (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`button[title="${title}"]`)
          );

        component.selectTab.set('common');
        component.multiMoveTargets.set(new Set([keeper.identifier]));
        fixture.detectChanges();
        expect(hiders()).toEqual([null, null]);

        component.selectTab.set('table');
        component.multiMoveTargets.set(new Set([goblin.identifier]));
        fixture.detectChanges();
        hiders()[0]!.click();
        expect(goblin.hideInventory).toBe(true);

        component.isMultiMove.set(true);
        component.multiMoveTargets.set(new Set([goblin.identifier]));
        fixture.detectChanges();
        hiders()[1]!.click();
        expect(goblin.hideInventory).toBe(false);
      });
    });

    describe('pressing a row inside a movable panel', () => {
      const originalCursor = PeerCursor.myCursor;
      const presses = ['mousedown', 'touchstart'] as const;

      function beSeat(role: PeerRole): void {
        PeerCursor.myCursor = {
          role,
          identifier: 'seat-cursor',
          isGameMaster: role === PeerRole.GameMaster,
        } as PeerCursor;
      }

      async function rowShown(): Promise<HTMLElement> {
        fixture.detectChanges();
        await fixture.whenStable();
        const row = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-testid="inventory-item"]');
        expect(row).not.toBeNull();
        return row!;
      }

      /** Whether a press on the row gets through to the panel, which brings the panel forward. */
      function pressReachesPanel(row: HTMLElement, type: (typeof presses)[number]): boolean {
        const panel = fixture.nativeElement as HTMLElement;
        let reached = false;
        const listener = () => (reached = true);
        panel.addEventListener(type, listener);
        row.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
        panel.removeEventListener(type, listener);
        return reached;
      }

      afterEach(() => {
        PeerCursor.myCursor = originalCursor;
      });

      it('brings the panel forward but keeps it still when a player presses a row they can file into a folder', async () => {
        beSeat(PeerRole.Player);
        putInShared('ゴブリン');
        component.selectTab.set('common');
        const row = await rowShown();

        for (const type of presses) expect(pressReachesPanel(row, type), type).toBe(true);
        expect(row.classList).toContain('panel-no-drag');
      });

      it('brings the panel forward but keeps it still when the game master presses a row they can hand over', async () => {
        beSeat(PeerRole.GameMaster);
        putOnTable('ゴブリン');
        component.selectTab.set('table');
        const row = await rowShown();

        for (const type of presses) expect(pressReachesPanel(row, type), type).toBe(true);
        expect(row.classList).toContain('panel-no-drag');
      });

      it('brings the panel forward but keeps it still when a player presses a row on a tab without folders', async () => {
        beSeat(PeerRole.Player);
        putOnTable('ゴブリン');
        component.selectTab.set('table');
        const row = await rowShown();

        for (const type of presses) expect(pressReachesPanel(row, type), type).toBe(true);
        expect(row.classList).toContain('panel-no-drag');
      });

      it('shows a grabbing hand over a row that can be carried', async () => {
        beSeat(PeerRole.Player);
        putOnTable('ゴブリン');
        component.selectTab.set('table');
        fixture.detectChanges();
        await fixture.whenStable();

        const row = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="inventory-item"]');
        expect(row?.classList).toContain('cursor-grab!');
      });

      it('shows no grabbing hand to a guest, who may not carry a row anywhere', async () => {
        beSeat(PeerRole.Guest);
        putInShared('ゴブリン');
        component.selectTab.set('common');
        fixture.detectChanges();
        await fixture.whenStable();

        const row = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="inventory-item"]');
        expect(row?.classList).not.toContain('cursor-grab!');
      });

      it('lets a guest move the panel by a row they may not file', async () => {
        beSeat(PeerRole.Guest);
        putInShared('ゴブリン');
        component.selectTab.set('common');
        const row = await rowShown();

        for (const type of presses) expect(pressReachesPanel(row, type), type).toBe(true);
        expect(row.classList).not.toContain('panel-no-drag');
      });
    });

    it('ticks only the rows the search left when everything is selected', () => {
      putOnTable('ゴブリン');
      putOnTable('村長');
      component.searchQuery.set('村長');
      component.isMultiMove.set(true);

      component.allTabBoxCheck();

      expect(component.multiMoveTargets().size).toBe(1);
      expect(component.filteredRows()[0].identifier).toBe([...component.multiMoveTargets()][0]);
    });
  });

  describe('showing a piece on the table', () => {
    function onTheWall(): GameCharacter {
      const character = GameCharacter.create('壁のぬし', 1, '');
      character.location = { name: 'table', x: 120, y: 80, surface: 'north-wall' };
      return character;
    }

    function spyOnFocus() {
      return vi.spyOn(TestBed.inject(TableFocusService), 'focusOn').mockImplementation(() => undefined);
    }

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('shows a piece from its menu through the table focus', () => {
      const piece = onTheWall();
      const focusOn = spyOnFocus();
      TestBed.inject(PointerDeviceService).primeForContextMenu(0, 0);
      const open = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);

      component.onContextMenu(new MouseEvent('contextmenu'), piece);
      const name = TestBed.inject(TRANSLATE_FN)('feature.inventory.contextMenu.showOnTable');
      open.mock.calls[0][1].find((action) => action.name === name)?.action?.();

      expect(focusOn).toHaveBeenCalledWith(piece);
    });

    it('shows a piece on a double click through the table focus', () => {
      const piece = onTheWall();
      const focusOn = spyOnFocus();
      const row = document.createElement('div');
      row.addEventListener('dblclick', (event) =>
        (component as unknown as { focusToObject(e: Event, o: GameCharacter): void }).focusToObject(event, piece)
      );

      row.dispatchEvent(new MouseEvent('dblclick'));

      expect(focusOn).toHaveBeenCalledWith(piece);
    });
  });
  describe('the row picked out as selected', () => {
    it('follows the piece selected anywhere, and stays on it while the selection moves to something that is not a piece', () => {
      const piece = GameCharacter.create('選ばれた', 1, '');
      const selection = TestBed.inject(SelectionSignalService);

      selection.selectObject(piece.identifier, piece.aliasName);
      expect(component.selectedIdentifier()).toBe(piece.identifier);

      selection.selectObject('not-a-piece', 'chat-tab');
      expect(component.selectedIdentifier()).toBe(piece.identifier);

      piece.destroy();
    });
  });

  describe('the personal tab, after a reconnection gives this seat another peer id', () => {
    let peerId: string;
    const made: GameCharacter[] = [];

    beforeEach(() => {
      peerId = 'peer-before';
      vi.spyOn(Network.instance, 'peerId', 'get').mockImplementation(() => peerId);
      fixture.detectChanges();
    });

    afterEach(() => {
      vi.restoreAllMocks();
      for (const character of made.splice(0)) character.destroy();
    });

    function standAt(name: string, location: string): GameCharacter {
      const character = GameCharacter.create(name, 1, '');
      character.setLocation(location);
      made.push(character);
      return character;
    }

    it('is still called personal, and is not a second shared tab', () => {
      peerId = 'peer-after';

      expect(component.inventoryTypes().map((tab) => component.getTabTitle(tab))).toEqual([
        'テーブル',
        '共有',
        '個人',
        '墓場',
      ]);
    });

    it('lists what stands at the peer id of now', () => {
      standAt('前の接続', 'peer-before');
      const now = standAt('今の接続', 'peer-after');
      peerId = 'peer-after';

      component.selectTab.set(PERSONAL_INVENTORY_TAB);

      expect(component.getInventory(PERSONAL_INVENTORY_TAB).tabletopObjects).toEqual([now]);
    });

    it('leaves the personal inventory out of where the picked pieces can go while it is the tab on view', () => {
      peerId = 'peer-after';
      component.selectTab.set(PERSONAL_INVENTORY_TAB);

      expect(component.multiMoveLocations().map((loc) => loc.tab)).toEqual(['table', 'common', 'graveyard']);
    });
  });

  describe('the turn order alone', () => {
    it('is reached from the one view button in the bar, past the table, and draws only the round, every piece on the table in it', async () => {
      const seat = PeerCursor.myCursor;
      PeerCursor.myCursor = { role: PeerRole.GameMaster, identifier: 'seat-cursor' } as PeerCursor;
      const pieces = ['先手', '後手'].map((name) => {
        const piece = GameCharacter.create(name, 1, '');
        piece.setLocation('table');
        return piece;
      });
      const panel = TestBed.inject(PanelService);
      const asked: boolean[] = [];
      const off = panel.shrinkRequest$.subscribe((shrink) => asked.push(shrink));
      const pressViewButton = () => {
        fixture.detectChanges();
        panel.headerControls()[0].press();
      };
      try {
        pressViewButton();
        pressViewButton();
        expect(asked).toEqual([false, true]);

        standShrunk(panel, true);
        fixture.detectChanges();
        await fixture.whenStable();

        const element = fixture.nativeElement as HTMLElement;
        expect(element.querySelector('[data-inventory-tab]')).toBeNull();
        expect([...element.querySelectorAll('i.material-icons')].map((icon) => icon.textContent?.trim())).toContain(
          'restart_alt'
        );
        const rounds = [...element.querySelectorAll('[data-turn-piece]')].map(
          (round) => round.getAttribute('aria-label')!.split(' / ')[0]
        );
        expect(rounds).toEqual(expect.arrayContaining(['先手', '後手']));
      } finally {
        off();
        standShrunk(panel, false);
        for (const piece of pieces) piece.destroy();
        PeerCursor.myCursor = seat;
      }
    });
  });
  describe('the list while it is empty', () => {
    const offered = (testId: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`);

    function seatAs(role: PeerRole): void {
      PeerCursor.myCursor = { role, identifier: 'seat-cursor' } as PeerCursor;
    }

    afterEach(() => {
      PeerCursor.myCursor = null!;
      vi.restoreAllMocks();
    });

    it('says so, and offers a seat that may place pieces to make the first one or bring one in', () => {
      seatAs(PeerRole.Player);
      const open = vi.spyOn(TestBed.inject(RoomPanelService), 'open').mockImplementation(() => undefined as never);
      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).textContent).toContain('インベントリは空です');
      offered('inventory-empty-create')!.click();
      offered('inventory-empty-import')!.click();

      expect(open.mock.calls.map(([panel]) => panel)).toEqual(['characterGenerator', 'characterImport']);
    });

    it('offers a guest nothing, who may place none', () => {
      seatAs(PeerRole.Guest);
      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).textContent).toContain('インベントリは空です');
      expect(offered('inventory-empty-create')).toBeNull();
    });

    it('offers nothing on a tab a new piece does not go to', () => {
      seatAs(PeerRole.Player);
      component.selectTab.set('common');
      fixture.detectChanges();

      expect(offered('inventory-empty-create')).toBeNull();
    });

    it('offers nothing where a search found nothing, which is not an empty list', () => {
      seatAs(PeerRole.Player);
      const character = GameCharacter.create('ゴブリン', 1, '');
      character.setLocation('table');
      component.searchQuery.set('zzz');
      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).textContent).toContain('一致するキャラクターがいません');
      expect(offered('inventory-empty-create')).toBeNull();
    });
  });
});

describe('GameObjectInventoryComponent in a panel laid out narrow', () => {
  const fit = signal({ narrow: true, low: false });
  let fixture: ComponentFixture<GameObjectInventoryComponent>;

  beforeEach(() => {
    localStorage.removeItem('ui-inventory-parts');
    TestBed.configureTestingModule({
      imports: [GameObjectInventoryComponent],
      providers: [...TEST_PROVIDERS, { provide: PanelBody, useValue: { fit, askNarrowBelow: () => () => {} } }],
    });
    fixture = TestBed.createComponent(GameObjectInventoryComponent);
  });

  afterEach(() => {
    localStorage.removeItem('ui-inventory-parts');
    Config.forget();
  });

  /** Which strip the display settings button stands in: the tabs' or the filter's. */
  function settingsStrip(): 'tabs' | 'filter' | null {
    fixture.detectChanges();
    const icon = [...(fixture.nativeElement as HTMLElement).querySelectorAll('i.material-icons')].find(
      (found) => found.textContent?.trim() === 'tune'
    );
    const strip = icon?.closest('[data-panel-ground]');
    if (strip?.querySelector('form[name="game-object-inventory"]')) return 'tabs';
    if ([...(strip?.querySelectorAll('i.material-icons') ?? [])].some((found) => found.textContent === 'filter_alt'))
      return 'filter';
    return null;
  }

  it('stands the buttons beside the tabs at the end of the filter strip, leaving the tabs the row', () => {
    fit.set({ narrow: true, low: false });

    expect(settingsStrip()).toBe('filter');
  });

  it('stands them there too in a low band', () => {
    fit.set({ narrow: false, low: true });

    expect(settingsStrip()).toBe('filter');
  });

  it('stands them there on a phone, whose screen the panel fills', () => {
    fit.set({ narrow: false, low: false });
    const compact = signal(true);
    Object.defineProperty(fixture.componentInstance, 'isCompact', { value: compact });

    expect(settingsStrip()).toBe('filter');
  });

  it('keeps them beside the tabs while the filter strip is put away', () => {
    fit.set({ narrow: true, low: false });
    fixture.debugElement.injector.get(InventoryViewPreferenceService).setShown('filter', false);

    expect(settingsStrip()).toBe('tabs');
  });

  it('keeps them beside the tabs once the panel is wide again', () => {
    fit.set({ narrow: false, low: false });

    expect(settingsStrip()).toBe('tabs');
  });
});
